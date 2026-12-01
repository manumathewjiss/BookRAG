"use client";

import { useEffect, useRef, useState } from "react";

type Option = { value: string; label: string };

export function MotionSelect({ id, label, value, options, onChange, disabled = false }: {
  id: string;
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const searchable = options.length > 12;
  const visibleOptions = searchable && search.trim()
    ? options.filter((option) => option.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    : options;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function focusOption(index: number) {
    if (!visibleOptions.length) return;
    const next = (index + visibleOptions.length) % visibleOptions.length;
    optionRefs.current[next]?.focus();
  }

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setSearch("");
    trigger.current?.focus();
  }

  return <div className="motion-select" ref={root}>
    <button ref={trigger} id={id} type="button" className="motion-select-trigger" aria-label={label}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-options`} disabled={disabled}
      onClick={() => { setSearch(""); setOpen((current) => !current); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setOpen(true);
          requestAnimationFrame(() => searchable ? root.current?.querySelector<HTMLInputElement>(".motion-select-search")?.focus() : focusOption(selectedIndex));
        }
      }}>
      <span>{options[selectedIndex]?.label ?? "Choose"}</span><span className="motion-select-chevron" aria-hidden="true" />
    </button>
    <div className="motion-select-menu" aria-hidden={!open} data-open={open}>
      {searchable && <input className="motion-select-search" type="search" aria-label={`Search ${label.toLowerCase()}`}
        placeholder={`Search ${label.toLowerCase()}…`} value={search} tabIndex={open ? 0 : -1}
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); focusOption(0); }
          if (event.key === "Escape") { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
        }} />}
      <div id={`${id}-options`} role="listbox" aria-label={label}>
      {visibleOptions.length === 0 && <div className="motion-select-empty">No matches</div>}
      {visibleOptions.map((option, index) => <button key={option.value} ref={(node) => { optionRefs.current[index] = node; }}
        type="button" role="option" aria-selected={option.value === value} tabIndex={open ? 0 : -1}
        onClick={() => choose(option.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            focusOption(index + (event.key === "ArrowDown" ? 1 : -1));
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            focusOption(event.key === "Home" ? 0 : visibleOptions.length - 1);
          } else if (event.key === "Escape" || event.key === "Tab") {
            setOpen(false);
            if (event.key === "Escape") { event.preventDefault(); trigger.current?.focus(); }
          }
        }}>
        {option.label}
      </button>)}
      </div>
    </div>
  </div>;
}
