import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  CornerDownRight,
  Edit3,
  Check,
  ArrowUpRight,
  BookMarked,
} from 'lucide-react';
import { createTocItemId, formatPageRange } from '../utils/tocUtils';

export default function TableOfContentsPage({
  items,
  totalPages,
  readOnly = false,
  onChangeItems,
  onNavigateToPage,
}) {
  const [editingId, setEditingId] = useState(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftStart, setDraftStart] = useState(2);
  const [draftEnd, setDraftEnd] = useState(2);

  const [newTitle, setNewTitle] = useState('');
  const [newStart, setNewStart] = useState(2);
  const [newEnd, setNewEnd] = useState(2);

  const clampPage = (val) => {
    const n = parseInt(val, 10);
    if (!Number.isFinite(n)) return 1;
    return Math.max(1, Math.min(totalPages, n));
  };

  const handleAddTopic = (e) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const s = clampPage(newStart);
    const end = Math.max(s, clampPage(newEnd));

    const entry = {
      id: createTocItemId(),
      title,
      startPage: s,
      endPage: end,
      children: [],
    };
    onChangeItems([...(items || []), entry]);
    setNewTitle('');
    setNewStart(Math.min(totalPages, end + 1));
    setNewEnd(Math.min(totalPages, end + 1));
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setDraftTitle(item.title || '');
    setDraftStart(item.startPage || 1);
    setDraftEnd(item.endPage || item.startPage || 1);
  };

  const saveEdit = (id, parentId = null) => {
    const title = draftTitle.trim() || 'Untitled Topic';
    const s = clampPage(draftStart);
    const e = Math.max(s, clampPage(draftEnd));

    const next = (items || []).map((item) => {
      if (!parentId && item.id === id) {
        return { ...item, title, startPage: s, endPage: e };
      }
      if (parentId && item.id === parentId) {
        return {
          ...item,
          children: (item.children || []).map((c) =>
            c.id === id ? { ...c, title, startPage: s, endPage: e } : c
          ),
        };
      }
      return item;
    });

    onChangeItems(next);
    setEditingId(null);
  };

  const deleteEntry = (id, parentId = null) => {
    if (!parentId) {
      onChangeItems((items || []).filter((item) => item.id !== id));
    } else {
      onChangeItems(
        (items || []).map((item) =>
          item.id === parentId
            ? {
              ...item,
              children: (item.children || []).filter((c) => c.id !== id),
            }
            : item
        )
      );
    }
  };

  const addSubtopic = (parentItem) => {
    const newChild = {
      id: createTocItemId(),
      title: 'New Subtopic',
      startPage: parentItem.startPage || 2,
      endPage: parentItem.endPage || parentItem.startPage || 2,
    };
    const next = (items || []).map((item) =>
      item.id === parentItem.id
        ? { ...item, children: [...(item.children || []), newChild] }
        : item
    );
    onChangeItems(next);
    startEdit(newChild);
  };

  return (
    <div className="pp-toc-page">
      <div className="pp-toc-header">
        <div className="pp-toc-kicker">
          <BookMarked size={16} />
          <span>PYAR PAGES INDEX</span>
        </div>
        <h1 className="pp-toc-title">TABLE OF CONTENTS</h1>

      </div>

      {!readOnly && (
        <form className="pp-toc-add-form" onSubmit={handleAddTopic}>
        <input
          type="text"
          className="pp-toc-input pp-toc-input-title"
          placeholder="Add a study topic (e.g., Sliding Window, Binary Search)…"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <div className="pp-toc-range-inputs">
          <label className="pp-toc-range-label">
            <span>From</span>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="pp-toc-num"
            />
          </label>
          <label className="pp-toc-range-label">
            <span>To</span>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              className="pp-toc-num"
            />
          </label>
        </div>
          <button type="submit" className="pp-toc-add-btn">
            <Plus size={15} />
            <span>Add Topic</span>
          </button>
        </form>
      )}

      <div className="pp-toc-list">
        {(!items || items.length === 0) && (
          <div className="pp-toc-empty">
            No topics yet. Add your first study topic above whenever you are ready!
          </div>
        )}

        {(items || []).map((item, idx) => {
          const isEditing = editingId === item.id;
          return (
            <div key={item.id} className="pp-toc-group">
              <div className="pp-toc-row">
                {isEditing ? (
                  <div className="pp-toc-edit-inline">
                    <input
                      type="text"
                      className="pp-toc-input"
                      value={draftTitle}
                      autoFocus
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEdit(item.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                    />
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      className="pp-toc-num"
                      value={draftStart}
                      onChange={(e) => setDraftStart(e.target.value)}
                    />
                    <span className="pp-toc-dash">–</span>
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      className="pp-toc-num"
                      value={draftEnd}
                      onChange={(e) => setDraftEnd(e.target.value)}
                    />
                    <button
                      type="button"
                      className="pp-toc-mini-btn is-save"
                      onClick={() => saveEdit(item.id)}
                      title="Save topic"
                    >
                      <Check size={14} />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="pp-toc-link"
                      onClick={() => onNavigateToPage(clampPage(item.startPage))}
                      title={`Jump to Page ${clampPage(item.startPage)}`}
                    >
                      <span className="pp-toc-index">{idx + 1}.</span>
                      <span className="pp-toc-name">{item.title}</span>
                      <span className="pp-toc-dots" />
                      <span className="pp-toc-pages">
                        {formatPageRange(item.startPage, item.endPage)}
                      </span>
                      <ArrowUpRight size={14} className="pp-toc-go" />
                    </button>
                    {!readOnly && (
                      <div className="pp-toc-actions">
                        <button
                          type="button"
                          className="pp-toc-mini-btn"
                          onClick={() => addSubtopic(item)}
                          title="Add subtopic"
                        >
                          <CornerDownRight size={13} />
                        </button>
                        <button
                          type="button"
                          className="pp-toc-mini-btn"
                          onClick={() => startEdit(item)}
                          title="Edit topic"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="pp-toc-mini-btn is-danger"
                          onClick={() => deleteEntry(item.id)}
                          title="Delete topic"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {Array.isArray(item.children) && item.children.length > 0 && (
                <div className="pp-toc-children">
                  {item.children.map((child, cIdx) => {
                    const isChildEditing = editingId === child.id;
                    return (
                      <div key={child.id} className="pp-toc-row is-child">
                        {isChildEditing ? (
                          <div className="pp-toc-edit-inline">
                            <input
                              type="text"
                              className="pp-toc-input"
                              value={draftTitle}
                              autoFocus
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit(child.id, item.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                            />
                            <input
                              type="number"
                              min={1}
                              max={totalPages}
                              className="pp-toc-num"
                              value={draftStart}
                              onChange={(e) => setDraftStart(e.target.value)}
                            />
                            <span className="pp-toc-dash">–</span>
                            <input
                              type="number"
                              min={1}
                              max={totalPages}
                              className="pp-toc-num"
                              value={draftEnd}
                              onChange={(e) => setDraftEnd(e.target.value)}
                            />
                            <button
                              type="button"
                              className="pp-toc-mini-btn is-save"
                              onClick={() => saveEdit(child.id, item.id)}
                              title="Save subtopic"
                            >
                              <Check size={14} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="pp-toc-link"
                              onClick={() => onNavigateToPage(clampPage(child.startPage))}
                              title={`Jump to Page ${clampPage(child.startPage)}`}
                            >
                              <span className="pp-toc-index">
                                {idx + 1}.{cIdx + 1}
                              </span>
                              <span className="pp-toc-name">{child.title}</span>
                              <span className="pp-toc-dots" />
                              <span className="pp-toc-pages">
                                {formatPageRange(child.startPage, child.endPage)}
                              </span>
                              <ArrowUpRight size={13} className="pp-toc-go" />
                            </button>
                            {!readOnly && (
                              <div className="pp-toc-actions">
                                <button
                                  type="button"
                                  className="pp-toc-mini-btn"
                                  onClick={() => startEdit(child)}
                                  title="Edit subtopic"
                                >
                                  <Edit3 size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="pp-toc-mini-btn is-danger"
                                  onClick={() => deleteEntry(child.id, item.id)}
                                  title="Delete subtopic"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
