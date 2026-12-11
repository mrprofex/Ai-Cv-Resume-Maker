import * as React from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { PRESET_JOB_ROLES } from '../../shared/types';
import { cn } from '../lib/utils';

export function JobRoleCombobox({
  value,
  onChange,
  placeholder = 'Search or enter any custom job role...',
  id,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  id?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const query = value.trim().toLowerCase();
  const filtered = PRESET_JOB_ROLES.filter((role) =>
    query ? role.toLowerCase().includes(query) : true,
  );
  const exactPreset = PRESET_JOB_ROLES.some((r) => r.toLowerCase() === query);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="flex h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-none focus-visible:border-[#6D5AE6] focus-visible:ring-2 focus-visible:ring-[#6D5AE6]/20"
        />
        <button
          type="button"
          aria-label="Toggle job role suggestions"
          onClick={() => setOpen((o) => !o)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
        >
          <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      {open && (
        <div className="absolute z-30 mt-1.5 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {value.trim() && !exactPreset && (
            <button
              type="button"
              onClick={() => {
                onChange(value.trim());
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-3.5 py-2 text-left text-sm text-[#6D5AE6] font-medium hover:bg-slate-50 cursor-pointer"
            >
              <span>Use custom role: &ldquo;{value.trim()}&rdquo;</span>
              <span className="text-xs text-slate-400">Custom</span>
            </button>
          )}
          {filtered.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => {
                onChange(role);
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-center justify-between px-3.5 py-2 text-left text-sm hover:bg-slate-50 cursor-pointer',
                value === role ? 'bg-[#6D5AE6]/8 font-medium text-[#172554]' : 'text-slate-700',
              )}
            >
              <span>{role}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
