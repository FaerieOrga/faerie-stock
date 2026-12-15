import React, { useState } from 'react';
import { X, Plus } from 'lucide-react';

const norm = (s) => (s || '').trim().toLowerCase();

/**
 * Saisie d'étiquettes libres (catégories de lieux).
 * value : string[] · suggestions : étiquettes déjà utilisées ailleurs
 */
const TagInput = ({ value = [], onChange, suggestions = [], placeholder }) => {
  const [text, setText] = useState('');

  const add = (raw) => {
    const tag = (raw || '').trim();
    if (!tag) return;
    if (value.some((v) => norm(v) === norm(tag))) {
      setText('');
      return;
    }
    // On réutilise l'orthographe existante si l'étiquette est déjà connue
    const known = suggestions.find((s) => norm(s) === norm(tag));
    onChange([...value, known || tag]);
    setText('');
  };

  const remaining = suggestions.filter(
    (s) =>
      !value.some((v) => norm(v) === norm(s)) &&
      (!text || norm(s).includes(norm(text)))
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((tag) => (
          <span
            key={tag}
            className="flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase"
          >
            {tag}
            <button
              type="button"
              onClick={() => onChange(value.filter((v) => v !== tag))}
              className="p-0.5 rounded hover:bg-white/20"
              title="Retirer"
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          value={text}
          placeholder={placeholder || 'Ajouter une catégorie…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(text);
            } else if (e.key === 'Backspace' && !text && value.length > 0) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => add(text)}
          className="flex-1 min-w-[8rem] px-2 py-1 bg-transparent text-sm font-bold outline-none"
        />
      </div>
      {remaining.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {remaining.slice(0, 12).map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(s)}
              className="flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-300 text-slate-400 text-[10px] font-black uppercase hover:text-indigo-600 hover:border-indigo-300"
            >
              <Plus size={10} /> {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default TagInput;
