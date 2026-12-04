import { useEffect } from 'react';

const FIELDS = /^(INPUT|TEXTAREA|SELECT)$/;

function isField(element: Element | null): element is HTMLElement {
  return element instanceof HTMLElement && FIELDS.test(element.tagName);
}

/**
 * Mede quanto o teclado virtual cobre a janela (edge-to-edge) e expõe o valor
 * em `--ds-kb-inset`.
 *
 * Importante: a medição é feita apenas em `resize`/`focus`, nunca em `scroll`.
 * O `scroll` do visualViewport também dispara quando o browser desloca a página
 * para mostrar o campo; reagir a ele (e voltar a chamar `scrollIntoView`) cria
 * um ciclo scroll → mede → desloca → scroll que faz a bottom sheet oscilar.
 * O campo só é reposicionado uma vez, após o teclado estabilizar, e sem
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

    const update = () => {
      frame = 0;

      // Não incluir `offsetTop`: o deslocamento da página muda ao rolar e
      // moveria a sheet por baixo do utilizador. A altura visível é estável
      // enquanto o teclado está aberto.
      const overlap = Math.max(0, Math.round(window.innerHeight - viewport.height));
      if (overlap === lastInset) return;

      lastInset = overlap;
      root.style.setProperty('--ds-kb-inset', `${overlap}px`);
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

    const revealField = (field: HTMLElement) => {
      const rect = field.getBoundingClientRect();
      const margin = 16;
      const visibleTop = viewport.offsetTop;
      const visibleBottom = viewport.offsetTop + viewport.height;
      const hiddenAbove = rect.top < visibleTop + margin;
      const hiddenBelow = rect.bottom > visibleBottom - margin;
      if (!hiddenAbove && !hiddenBelow) return;

      field.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    };

    const handleFocus = (event: FocusEvent) => {
      const field = event.target;
      if (!isField(field as Element | null)) return;

      window.clearTimeout(focusTimer);
      // Espera o teclado terminar de abrir e garante uma única correção.
      focusTimer = window.setTimeout(() => {
        schedule();
        revealField(field as HTMLElement);
      }, 350);
    };

    const handleBlur = () => {
      window.clearTimeout(focusTimer);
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
