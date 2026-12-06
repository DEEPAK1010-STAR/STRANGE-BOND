/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from "react";
import { Search, Loader2, Smile, Sparkles } from "lucide-react";

interface GifSelectorProps {
  onSelect: (gifUrl: string) => void;
  onClose: () => void;
}

interface CuratedGif {
  id: string;
  title: string;
  url: string;
  category: string;
}

// Solid Curated list of funny, descriptive GIFs with high-quality and verified hosting
const CURATED_GIFS: CuratedGif[] = [
  // Greetings
  { id: "g1", title: "Wave Hello", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExM3N5YTNwMjU3Nnczc3F3Y3E0ZHB3ZDA2eTFzdms0eDYwYmZ4NWRubCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/VdfSFpD8j6f8L7V08Y/giphy.gif", category: "Greeting" },
  { id: "g2", title: "Minion Greeting", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExM3hjdG5mdTh0OHU3ajlvdTBsa2V5MHEzb2NqZDllMTJka3dtbnVtcCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/10t567IKII9oR2/giphy.gif", category: "Greeting" },
  
  // Laughing
  { id: "l1", title: "Joyful Laugh", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExbzdrZmE3a216cDY5ZnFrNzF0NXV2dnkybGlwcWhhbHpqeTJ5eHRjOCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3osxYk9qCOdAcoeI4E/giphy.gif", category: "Laughing" },
  { id: "l2", title: "Cat Laughing", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExejN6enA0d2Qydmd2dTYyaHBjdDFlMTZ4Y3h6ODF0NjhkdnA1dHNoayZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/C9x8gX02SnMIo/giphy.gif", category: "Laughing" },

  // Thanks
  { id: "t1", title: "Heartfelt Thanks", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExaDZmbWdwbnd4NDMwbHNqd2NpaGQyYmRtZzRsdmZ0MHVsc3g1bmlmbCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/BYoRqTmcgzHdQeL9Sb/giphy.gif", category: "Thanks" },
  { id: "t2", title: "Cute Thank You", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExZGphY3kzbDJyeGJvMHJkcDYxYTZ0ZHc5ZmN3N2YxeXcybzd2MmZrcyZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/GvjRy6pUMUjQY/giphy.gif", category: "Thanks" },

  // Shocked
  { id: "s1", title: "What!", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExcTYwNmthd2FkdmVxM3JleWptc2J3YzhhbGtxZHp2dWNxczloMGdqdCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/26ufDipOdXM5SrtI4/giphy.gif", category: "Shocked" },
  { id: "s2", title: "Mind Blown", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdGFtMnZ3aXB3cDQzOWgxbzNpaDNtYnM0Mm40eGlncjNhcTB3Mm82MSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/l0Ixr9aYiw70Y96eY/giphy.gif", category: "Shocked" },

  // Memes
  { id: "m1", title: "Popcorn Watching", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExd2Jjd2ZjcDdsYTBwdjloODZ1Y3ZwbmdhZHFhbmtmcnE0cHdqZjVneSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/hVTouqNmVKiNa/giphy.gif", category: "Meme" },
  { id: "m2", title: "Thump Up Dog", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExcGwyN2lzOWthODR5NjdzYTRiMGdwOXN0MzE2OGlyb25jNWsyanlmbCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/NEvPzZ9Ko1RFAJALPh/giphy.gif", category: "Meme" },
  { id: "m3", title: "Homer Backing Away", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExOHpqdWtyMHFyMzhsaTBkcDFuajc0MDFlNzU4YjBpd3FtbGV2Y3o5aiZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/COYGe9rZvfiaQ/giphy.gif", category: "Meme" },
  { id: "m4", title: "Drake No/Yes", url: "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExNXh5amxnb3Ezd2tveDA5NGVndm5rcWRmdTBrMmkxcmpsMWc1M2c2aCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/d1E1YlkOTe4dbN8k/giphy.gif", category: "Meme" }
];

export default function GifSelector({ onSelect, onClose }: GifSelectorProps) {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<string>("All");
  const [giphys, setGiphys] = useState<Array<{ id: string; url: string; title: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const categories = ["All", "Greeting", "Laughing", "Thanks", "Shocked", "Meme"];

  // Query custom Giphy Search API with public rate-limited developer credentials elegantly
  const handleSearch = async (query: string) => {
    if (!query.trim()) {
      setGiphys([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      // Using GIPHY public api beta key which has safe-searched content of general public interest
      // Safe fallback if public key rate limits are hit
      const response = await fetch(
        `https://api.giphy.com/v1/gifs/search?api_key=dc6zaTOxFJmzC&q=${encodeURIComponent(
          query
        )}&limit=16&rating=g`
      );
      if (!response.ok) {
        throw new Error("Giphy network error");
      }
      const json = await response.json();
      if (json.data && json.data.length > 0) {
        const results = json.data.map((item: any) => ({
          id: item.id,
          title: item.title,
          url: item.images.fixed_height.url,
        }));
        setGiphys(results);
      } else {
        setGiphys([]);
      }
    } catch (e) {
      console.warn("Falling back to curated filters:", e);
      setError("Note: Live search is rate-limited. Please use curated stickers below.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search) {
        handleSearch(search);
      } else {
        setGiphys([]);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [search]);

  // Determine which GIFs to render
  const filteredGifs = CURATED_GIFS.filter((gif) => {
    if (activeTab === "All") return true;
    return gif.category === activeTab;
  });

  return (
    <div className="flex flex-col h-80 w-full bg-zinc-950 border border-white/[0.04] rounded-2xl overflow-hidden shadow-2xl">
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-[#0d0d12] border-b border-white/[0.03]">
        <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs uppercase tracking-wider font-mono">
          <Smile className="w-4 h-4 text-emerald-450" />
          <span>Select Sticker Attachment</span>
        </div>
        <button
          onClick={onClose}
          className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-400 hover:text-white px-2.5 py-1 rounded bg-zinc-900 border border-white/[0.04] cursor-pointer"
        >
          Close
        </button>
      </div>

      {/* Search Input bar */}
      <div className="p-2.5 border-b border-white/[0.03] bg-[#0c0c10]/40">
        <div className="relative">
          <input
            type="text"
            className="w-full text-xs py-2 pl-9 pr-4 bg-zinc-950 text-zinc-200 border border-white/[0.04] rounded-xl focus:outline-none focus:border-emerald-500/40 focus:shadow-[0_0_15px_rgba(16,185,129,0.1)] transition duration-200 font-semibold"
            placeholder="Search thousands of GIFs via Giphy..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search className="absolute left-3 top-3 w-3.5 h-3.5 text-zinc-500" />
        </div>
      </div>

      {/* Categories chips (Only visible when not doing search query) */}
      {!search && (
        <div className="flex items-center gap-1.5 px-3 py-2 bg-[#090a0d] overflow-x-auto no-scrollbar border-b border-white/[0.03]">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveTab(cat)}
              className={`text-[9px] px-3 py-1 rounded-full whitespace-nowrap font-bold tracking-wider uppercase transition ${
                activeTab === cat
                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-extrabold"
                  : "bg-zinc-900 text-zinc-500 hover:text-zinc-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Grid container */}
      <div className="flex-1 overflow-y-auto p-3 bg-zinc-950/40 text-xs no-scrollbar">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-10 text-zinc-400">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-400 mb-2" />
            <span>Searching Giphy servers...</span>
          </div>
        ) : search ? (
          <>
            {error && (
              <div className="text-[10px] px-2 py-1 bg-amber-500/10 text-amber-500 border border-amber-500/10 rounded mb-2 leading-tight">
                {error}
              </div>
            )}
            {giphys.length > 0 ? (
              <div className="grid grid-cols-4 gap-2">
                {giphys.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => onSelect(g.url)}
                    className="aspect-square bg-zinc-950 rounded-xl overflow-hidden group hover:ring-2 hover:ring-emerald-500/50 transition relative cursor-pointer"
                  >
                    <img
                      src={g.url}
                      alt={g.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center py-10 text-zinc-500 font-medium">No matching search query found.</div>
            )}
          </>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {filteredGifs.map((gif) => (
              <button
                key={gif.id}
                onClick={() => onSelect(gif.url)}
                className="aspect-square bg-zinc-950 rounded-xl overflow-hidden group hover:ring-2 hover:ring-emerald-500/50 transition relative cursor-pointer"
              >
                <img
                  src={gif.url}
                  alt={gif.title}
                  className="w-full h-full object-cover animate-fade-in"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                  <span className="text-[8px] text-emerald-400 font-extrabold uppercase font-mono tracking-wider px-2 text-center">{gif.category}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
