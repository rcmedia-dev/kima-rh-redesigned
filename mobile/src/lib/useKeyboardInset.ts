import { useEffect } from 'react';

const FIELDS = /^(INPUT|TEXTAREA|SELECT)$/;

function isField(element: Element | null): element is HTMLElement {
  return element instanceof HTMLElement && FIELDS.test(element.tagName);
}

/**
 * Devolve o primeiro antepassado que realmente faz scroll vertical.
 * O `scrollIntoView` alinha o campo à base da área de scroll, que continua
 * atrás do teclado quando este é sobreposto; por isso rolarmos nós próprios.
 */
function findScrollParent(element: HTMLElement): HTMLElement | null {
  let node = element.parentElement;
  while (node) {
    const style = window.getComputedStyle(node);
    const scrollable = /(auto|scroll|overlay)/.test(style.overflowY);
    if (scrollable && node.scrollHeight > node.clientHeight + 1) return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Mede quanto o teclado virtual cobre a janela (edge-to-edge) e expõe o valor
 * em `--ds-kb-inset`.
 *
 * Importante: a medição é feita apenas em `resize`/`focus`, nunca em `scroll`.
 * O `scroll` do visualViewport também dispara quando o browser desloca a página
 * para mostrar o campo; reagir a ele (e voltar a chamar `scrollIntoView`) cria
 * um ciclo scroll → mede → desloca → scroll que faz a bottom sheet oscilar.
 * O campo é reposicionado depois de a altura do viewport estabilizar, sem
 * animação, para não realimentar o ciclo.
 */
export function useKeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const root = document.documentElement;
    let frame = 0;
    let settleTimer = 0;
    let focusTimer = 0;
    let lastInset = -1;
    let focusedField: HTMLElement | null = null;

    /**
     * Move o campo focado para dentro da área visível (acima do teclado).
     * Rolamos o antepassado scrollável em vez de usar `scrollIntoView`, porque
     * a base dessa área continua debaixo do teclado em modo overlay.
     */
    const revealField = (field: HTMLElement | null) => {
      if (!field || !field.isConnected) return;

      const rect = field.getBoundingClientRect();
      const margin = 24;
      const visibleTop = viewport.offsetTop;
      const visibleBottom = viewport.offsetTop + viewport.height;

      let delta = 0;
      if (rect.bottom > visibleBottom - margin) {
        delta = rect.bottom - (visibleBottom - margin);
      } else if (rect.top < visibleTop + margin) {
        delta = rect.top - (visibleTop + margin);
      }
      if (!delta) return;

      const scroller = findScrollParent(field);
      if (scroller) {
        scroller.scrollBy({ top: delta, behavior: 'auto' });
      } else {
        window.scrollBy({ top: delta, behavior: 'auto' });
      }
    };

    const update = () => {
      frame = 0;

      // Não incluir `offsetTop`: o deslocamento da página muda ao rolar e
      // moveria a sheet por baixo do utilizador. A altura visível é estável
      // enquanto o teclado está aberto.
      const overlap = Math.max(0, Math.round(window.innerHeight - viewport.height));
      if (overlap !== lastInset) {
        lastInset = overlap;
        root.style.setProperty('--ds-kb-inset', `${overlap}px`);
      }

      // O teclado já estabilizou: garantir que o campo focado está visível.
      revealField(focusedField);
    };

    // Durante a animação de abertura do teclado, `innerHeight` e
    // `visualViewport.height` mudam em frames diferentes. Aplicar cada valor
    // intermédio faria a sheet subir e descer aos solavancos; só aplicamos
    // depois de a altura ficar estável.
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(update, 120);
      });
    };

    const handleFocus = (event: FocusEvent) => {
      const field = event.target;
      if (!isField(field as Element | null)) return;

      focusedField = field as HTMLElement;
      window.clearTimeout(focusTimer);
      // Primeira tentativa logo após o foco e nova correção quando o teclado
      // terminar de abrir (o `update` também reposiciona o campo).
      focusTimer = window.setTimeout(() => {
        schedule();
        revealField(field as HTMLElement);
      }, 350);
    };

    const handleBlur = (event: FocusEvent) => {
      window.clearTimeout(focusTimer);
      if (event.target === focusedField) focusedField = null;
    };

    update();
    viewport.addEventListener('resize', schedule);
    window.addEventListener('resize', schedule);
    document.addEventListener('focusin', handleFocus);
    document.addEventListener('focusout', handleBlur);

    return () => {
      viewport.removeEventListener('resize', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', handleFocus);
      document.removeEventListener('focusout', handleBlur);
      window.clearTimeout(focusTimer);
      window.clearTimeout(settleTimer);
      if (frame) window.cancelAnimationFrame(frame);
      root.style.removeProperty('--ds-kb-inset');
    };
  }, []);
}
