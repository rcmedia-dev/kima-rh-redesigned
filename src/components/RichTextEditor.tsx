import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { FontFamily, FontSize, LineHeight, TextStyle } from '@tiptap/extension-text-style';
import { TextAlign } from '@tiptap/extension-text-align';
import { Placeholder } from '@tiptap/extension-placeholder';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { DsSelect } from './ds';

const FONT_FAMILIES = [
  { value: 'Arial', label: 'Arial' },
  { value: 'Times New Roman', label: 'Times New Roman' },
];

const FONT_SIZES = ['10px', '11px', '12px', '13px', '14px', '15px', '16px', '18px', '20px', '22px', '24px', '28px', '32px', '36px'];

const LINE_HEIGHTS = ['1', '1.15', '1.3', '1.5', '1.7', '2'];

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

function ToolbarButton({
  active,
  label,
  onClick,
  children,
}: {
  active?: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid h-8 w-8 place-items-center rounded-[7px] text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring',
        active && 'bg-ds-brand-soft text-ds-brand-ink'
      )}
    >
      {children}
    </button>
  );
}

export function RichTextEditor({ value, onChange, placeholder = 'Escreva o comunicado…' }: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      TextStyle,
      FontFamily,
      FontSize,
      LineHeight.configure({ types: ['paragraph', 'heading'] }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder }),
    ],
    content: value || '<p></p>',
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: 'tiptap' },
    },
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (value && value !== current) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) {
    return <div className="min-h-[320px] rounded-ds-sm border border-ds-line-strong bg-ds-surface" />;
  }

  const textStyle = editor.getAttributes('textStyle');
  const paragraphAttrs = editor.getAttributes('paragraph');
  const headingAttrs = editor.getAttributes('heading');
  const fontFamily = (textStyle.fontFamily as string | undefined) ?? 'Arial';
  const fontSize = (textStyle.fontSize as string | undefined) ?? '16px';
  const lineHeight =
    (paragraphAttrs.lineHeight as string | undefined) ??
    (headingAttrs.lineHeight as string | undefined) ??
    '1.5';

  return (
    <div className="circular-editor overflow-hidden rounded-ds-sm border border-ds-line-strong bg-ds-surface">
      <div className="flex flex-wrap items-center gap-1 border-b border-ds-line-soft bg-ds-surface-muted px-2 py-1.5">
        <DsSelect
          value={fontFamily}
          onChange={(event) => {
            const next = event.target.value;
            editor.chain().focus().setFontFamily(next).run();
          }}
          options={FONT_FAMILIES}
          aria-label="Tipo de letra"
          className="h-8 w-[148px] text-ds-xs"
        />
        <DsSelect
          value={fontSize}
          onChange={(event) => editor.chain().focus().setFontSize(event.target.value).run()}
          options={FONT_SIZES.map((size) => ({ value: size, label: size.replace('px', '') }))}
          aria-label="Tamanho do texto"
          className="h-8 w-[72px] text-ds-xs"
        />
        <DsSelect
          value={lineHeight}
          onChange={(event) => editor.chain().focus().setLineHeight(event.target.value).run()}
          options={LINE_HEIGHTS.map((height) => ({ value: height, label: `Altura ${height}` }))}
          aria-label="Altura da linha"
          className="h-8 w-[118px] text-ds-xs"
        />

        <span className="mx-1 h-5 w-px bg-ds-line" />

        <ToolbarButton
          active={editor.isActive('bold')}
          label="Negrito"
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('italic')}
          label="Itálico"
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('underline')}
          label="Sublinhado"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-ds-line" />

        <ToolbarButton
          active={editor.isActive({ textAlign: 'left' })}
          label="Alinhar à esquerda"
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
        >
          <AlignLeft className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive({ textAlign: 'center' })}
          label="Centrar"
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
        >
          <AlignCenter className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive({ textAlign: 'right' })}
          label="Alinhar à direita"
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
        >
          <AlignRight className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive({ textAlign: 'justify' })}
          label="Justificar"
          onClick={() => editor.chain().focus().setTextAlign('justify').run()}
        >
          <AlignJustify className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-ds-line" />

        <ToolbarButton
          active={editor.isActive('bulletList')}
          label="Lista com marcadores"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('orderedList')}
          label="Lista numerada"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-ds-line" />

        <ToolbarButton
          label="Desfazer"
          onClick={() => editor.chain().focus().undo().run()}
        >
          <Undo2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Refazer"
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Limpar formatação"
          onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().unsetLineHeight().run()}
        >
          <RemoveFormatting className="h-4 w-4" />
        </ToolbarButton>
      </div>

      <EditorContent editor={editor} />
    </div>
  );
}
