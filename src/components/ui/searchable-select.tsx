import { useState, useRef, useEffect } from 'react';
import { Search, ChevronDown, X } from 'lucide-react';

interface Option {
  id: string;
  name: string;
  [key: string]: any;
}

interface SearchableSelectProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyMessage?: string;
  className?: string;
  maxDisplayedOptions?: number;
}

export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Select option...',
  emptyMessage = 'No options found',
  className = '',
  maxDisplayedOptions = 100,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find(opt => opt.id === value);

  const normalize = (str: string) => str.toLowerCase().replace(/[\s\.\-_]/g, '');

  const filteredOptions = options.filter(opt => {
    const searchNormalized = normalize(search);
    if (!searchNormalized) return true;
    
    // Search across all string/number properties of the option
    return Object.values(opt).some(val => {
      const valStr = String(val ?? '');
      return normalize(valStr).includes(searchNormalized);
    });
  });

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setSearch('');
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg bg-white cursor-pointer flex items-center justify-between focus-within:ring-2 focus-within:ring-blue-500 group"
      >
        <span className={`truncate mr-2 ${selectedOption ? 'text-gray-900 font-medium' : 'text-gray-400'}`}>
          {selectedOption ? selectedOption.name : placeholder}
        </span>
        <div className="flex items-center space-x-1">
          {value && (
            <X 
              className="w-4 h-4 text-gray-400 hover:text-red-500 transition-colors cursor-pointer" 
              onClick={handleClear}
            />
          )}
          <ChevronDown className={`w-4 h-4 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      </div>

      {isOpen && (
        <div className="absolute z-50 w-full mt-1 bg-white border-2 border-gray-300 rounded-lg shadow-lg overflow-hidden">
          <div className="p-2 border-b">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                autoFocus
                type="text"
                placeholder="Search..."
                className="w-full pl-8 pr-8 py-1.5 text-sm border-2 border-gray-200 rounded-md focus:outline-none focus:border-blue-500"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto">
            {options.length === 0 ? (
              <div className="px-3 py-6 text-center text-gray-400 italic text-sm">
                Loading options...
              </div>
            ) : filteredOptions.length > 0 ? (
              <>
                {filteredOptions.slice(0, maxDisplayedOptions).map(opt => (
                  <div
                    key={opt.id}
                    onClick={() => {
                      onChange(opt.id);
                      setIsOpen(false);
                      setSearch('');
                    }}
                    className={`px-3 py-2 text-sm hover:bg-gray-100 cursor-pointer ${
                      value === opt.id ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700'
                    }`}
                  >
                    {opt.name}
                  </div>
                ))}
                {filteredOptions.length > maxDisplayedOptions && (
                  <div className="px-3 py-2 text-xs text-gray-400 bg-gray-50 border-t text-center font-medium sticky bottom-0">
                    Showing top {maxDisplayedOptions} of {filteredOptions.length} results. Please type to search.
                  </div>
                )}
              </>
            ) : (
              <div className="px-3 py-4 text-sm text-gray-500 text-center italic">
                {emptyMessage}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
