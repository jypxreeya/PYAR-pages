import { Extension } from '@tiptap/core';

const MAX_INDENT = 6;
const INDENT_PX = 28;

export const Indent = Extension.create({
  name: 'indent',

  addOptions() {
    return {
      types: ['paragraph', 'heading'],
      minLevel: 0,
      maxLevel: MAX_INDENT,
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const dataIndent = element.getAttribute('data-indent');
              if (dataIndent) {
                const parsed = parseInt(dataIndent, 10);
                if (Number.isFinite(parsed)) {
                  return Math.max(0, Math.min(MAX_INDENT, parsed));
                }
              }
              const ml = element.style?.marginLeft;
              if (ml) {
                const px = parseFloat(ml);
                if (Number.isFinite(px) && px > 0) {
                  return Math.max(0, Math.min(MAX_INDENT, Math.round(px / INDENT_PX)));
                }
              }
              return 0;
            },
            renderHTML: (attributes) => {
              const level = Number(attributes.indent) || 0;
              if (level <= 0) return {};
              return {
                'data-indent': String(level),
                style: `margin-left: ${level * INDENT_PX}px`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const updateIndent =
      (delta) =>
      ({ tr, state, dispatch }) => {
        const { selection } = state;
        let changed = false;

        state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
          if (this.options.types.includes(node.type.name)) {
            const current = Number(node.attrs.indent) || 0;
            const next = Math.max(
              this.options.minLevel,
              Math.min(this.options.maxLevel, current + delta)
            );
            if (next !== current) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
              changed = true;
            }
          }
        });

        if (changed && dispatch) {
          dispatch(tr);
        }
        return changed;
      };

    return {
      indent:
        () =>
        ({ editor, commands }) => {
          if (editor.isActive('listItem')) {
            return commands.sinkListItem('listItem');
          }
          return updateIndent(1)({
            tr: editor.state.tr,
            state: editor.state,
            dispatch: editor.view.dispatch,
          });
        },
      outdent:
        () =>
        ({ editor, commands }) => {
          if (editor.isActive('listItem')) {
            return commands.liftListItem('listItem');
          }
          return updateIndent(-1)({
            tr: editor.state.tr,
            state: editor.state,
            dispatch: editor.view.dispatch,
          });
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.isActive('codeBlock')) {
          return this.editor.commands.insertContent('    ');
        }
        if (this.editor.isActive('table')) {
          return false;
        }
        return this.editor.commands.indent();
      },
      'Shift-Tab': () => {
        if (this.editor.isActive('table')) {
          return false;
        }
        return this.editor.commands.outdent();
      },
    };
  },
});
