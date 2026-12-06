import { useEffect, useState } from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';

interface QuickNote {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
}

const NOTES_STORAGE_KEY = 'hub-quick-notes-v1';

function loadNotes(): QuickNote[] {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as QuickNote[];
  } catch {
    // Ignore storage errors
  }
  return [
    {
      id: 'welcome-note',
      title: 'Rascunho do dia',
      body: 'Use este espaço estilo Notion para anotar observações de OCRs, IDs de chamados ou pautas de RDM.',
      updatedAt: new Date().toISOString(),
    },
  ];
}

export function NotesModule() {
  const [notes, setNotes] = useState<QuickNote[]>(loadNotes);
  const [activeId, setActiveId] = useState<string>(() => notes[0]?.id ?? '');

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // Ignore storage errors
    }
  }, [notes]);

  const activeNote = notes.find((n) => n.id === activeId) ?? notes[0] ?? null;

  const handleAddNote = () => {
    const created: QuickNote = {
      id: crypto.randomUUID(),
      title: 'Nova nota',
      body: '',
      updatedAt: new Date().toISOString(),
    };
    setNotes((prev) => [created, ...prev]);
    setActiveId(created.id);
  };

  const handleUpdate = (patch: Partial<Pick<QuickNote, 'title' | 'body'>>) => {
    if (!activeNote) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id
          ? { ...n, ...patch, updatedAt: new Date().toISOString() }
          : n
      )
    );
  };

  const handleDelete = (id: string) => {
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== id);
      if (activeId === id) setActiveId(next[0]?.id ?? '');
      return next;
    });
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <FileText size={24} /> Notas Rápidas
          </h1>
          <p className="page-subtitle">
            Rascunhos rápidos salvos localmente no seu navegador.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={handleAddNote}>
          <Plus size={15} /> Nova nota
        </button>
      </div>

      <div className="notes-grid">
        <ul className="notes-list" aria-label="Lista de notas">
          {notes.map((note) => (
            <li key={note.id} className={`notes-list-item ${note.id === activeNote?.id ? 'is-active' : ''}`}>
              <button
                type="button"
                className="notes-select-btn"
                onClick={() => setActiveId(note.id)}
              >
                <strong>{note.title || 'Sem título'}</strong>
                <span className="hint-text">
                  {new Date(note.updatedAt).toLocaleDateString('pt-BR')}
                </span>
              </button>
              {notes.length > 1 && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Excluir ${note.title}`}
                  onClick={() => handleDelete(note.id)}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </li>
          ))}
        </ul>

        {activeNote ? (
          <div className="notes-editor">
            <input
              type="text"
              aria-label="Título da nota"
              className="notion-title-input"
              value={activeNote.title}
              onChange={(e) => handleUpdate({ title: e.target.value })}
              placeholder="Título da nota..."
            />
            <textarea
              aria-label="Conteúdo da nota"
              className="notes-textarea"
              value={activeNote.body}
              onChange={(e) => handleUpdate({ body: e.target.value })}
              placeholder="Escreva livremente..."
            />
          </div>
        ) : (
          <div className="empty-state">Crie uma nota para começar.</div>
        )}
      </div>
    </div>
  );
}
