import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Plus,
  Trash2,
  ArrowLeft,
  Box,
  MapPin,
  Package,
  Search,
  X,
  Edit2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { supabase } from "../../api/supabase";
import {
  fetchPlaceCategories,
  ensurePlaceCategories,
  mergeCategories,
} from "../../utils/placeCategories";

const norm = (s) => (s || "").trim().toLowerCase();
const crateNum = (v) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) || n <= 0 ? 0 : n;
};
const crateTitle = (n) => (n > 0 ? `Caisse ${n}` : "Vrac (sans caisse)");
let uid = 0;
const newKey = () => `c${Date.now()}_${uid++}`;

/** Recherche d'un objet du stock, avec sa caisse actuelle */
const ObjectSearchInput = ({ objects, exclude = [], onPick }) => {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  const filtered = useMemo(() => {
    const q = norm(query);
    if (!q) return [];
    const ex = new Set(exclude.map(norm));
    return objects
      .filter((o) => norm(o.name).includes(q) && !ex.has(norm(o.name)))
      .slice(0, 12);
  }, [query, objects, exclude]);

  useEffect(() => {
    const handle = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target))
        setIsOpen(false);
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  return (
    <div ref={wrapperRef} className="w-full">
      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          type="text"
          placeholder="Ajouter un objet à cette caisse..."
          className="w-full p-3 pl-9 bg-white rounded-xl font-bold text-sm border-2 border-slate-100 focus:border-blue-400 outline-none"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
        />
      </div>
      {isOpen && query && (
        <div className="w-full mt-2 bg-white rounded-xl shadow-sm border border-slate-200 py-1 max-h-64 overflow-y-auto">
          {filtered.length > 0 ? (
            filtered.map((o) => (
              <button
                key={o.id}
                type="button"
                className="w-full text-left px-4 py-2 text-sm font-bold text-slate-600 hover:bg-blue-50 hover:text-blue-600 flex justify-between gap-2"
                onClick={() => {
                  onPick(o);
                  setQuery("");
                  setIsOpen(false);
                }}
              >
                <span className="truncate">{o.name}</span>
                <span className="shrink-0 text-[10px] text-slate-400 uppercase">
                  {crateNum(o.crate) > 0 ? `caisse ${o.crate}` : "vrac"}
                </span>
              </button>
            ))
          ) : (
            <div className="px-4 py-2 text-xs text-slate-400 italic">
              Aucun résultat
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** Parcours des caisses du stock : on voit le contenu avant d'ajouter */
const CratePicker = ({ stock, usedCrates, onAdd, onClose }) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(null);

  const crateList = useMemo(() => {
    const map = new Map();
    stock.forEach((o) => {
      const n = crateNum(o.crate);
      if (!map.has(n)) map.set(n, []);
      map.get(n).push(o);
    });
    return [...map.entries()]
      .map(([n, objs]) => ({
        n,
        objs: objs.sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .sort((a, b) => (a.n || 1e9) - (b.n || 1e9));
  }, [stock]);

  const q = norm(query);
  const visible = crateList.filter(
    (c) =>
      !q ||
      String(c.n).includes(q) ||
      (c.n === 0 && "vrac".includes(q)) ||
      c.objs.some((o) => norm(o.name).includes(q)),
  );

  return (
    <div className="bg-indigo-50/60 border-2 border-indigo-100 rounded-[2rem] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
          Choisir une caisse du stock
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400"
          >
            <X size={18} />
          </button>
        )}
      </div>
      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          type="text"
          placeholder="N° de caisse ou nom d'objet..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full p-3 pl-9 bg-white rounded-xl font-bold text-sm border-2 border-slate-100 focus:border-indigo-400 outline-none"
        />
      </div>
      <div className="space-y-2 max-h-[28rem] overflow-y-auto pr-1">
        {visible.length === 0 && (
          <p className="text-xs text-slate-400 italic px-1">
            Aucune caisse trouvée.
          </p>
        )}
        {visible.map((c) => {
          const used = usedCrates.includes(c.n);
          const isOpen = open === c.n || (q && !String(c.n).includes(q));
          return (
            <div
              key={c.n}
              className="bg-white rounded-2xl border border-slate-100"
            >
              <div className="flex items-center gap-2 p-3">
                <button
                  type="button"
                  onClick={() => setOpen(open === c.n ? null : c.n)}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left"
                >
                  <Box size={16} className="text-indigo-500 shrink-0" />
                  <span className="font-black text-sm uppercase text-slate-700 truncate">
                    {crateTitle(c.n)}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 shrink-0">
                    {c.objs.length} objet(s)
                  </span>
                  {isOpen ? (
                    <ChevronUp size={16} className="text-slate-300 shrink-0" />
                  ) : (
                    <ChevronDown
                      size={16}
                      className="text-slate-300 shrink-0"
                    />
                  )}
                </button>
                <button
                  type="button"
                  disabled={used}
                  onClick={() => onAdd(c.n)}
                  className="shrink-0 px-3 py-2 rounded-xl text-[10px] font-black uppercase bg-indigo-600 text-white disabled:bg-slate-100 disabled:text-slate-400 flex items-center gap-1"
                >
                  {used ? (
                    "Dans le kit"
                  ) : (
                    <>
                      <Plus size={12} /> Ajouter
                    </>
                  )}
                </button>
              </div>
              {isOpen && (
                <ul className="px-4 pb-3 space-y-1 border-t border-slate-50 pt-2">
                  {c.objs.map((o) => (
                    <li
                      key={o.id}
                      className={`flex justify-between gap-2 text-xs font-bold ${
                        q && norm(o.name).includes(q)
                          ? "text-indigo-600"
                          : "text-slate-500"
                      }`}
                    >
                      <span className="min-w-0 break-words">{o.name}</span>
                      <span className="shrink-0 text-slate-400">
                        ×{o.quantity ?? 1}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => {
          const v = window.prompt(
            "Numéro de la caisse à créer vide (laisser vide pour du vrac) :",
            "",
          );
          if (v === null) return;
          onAdd(crateNum(v), true);
        }}
        className="w-full py-3 rounded-xl border-2 border-dashed border-indigo-200 text-indigo-500 text-[10px] font-black uppercase"
      >
        + Caisse vide (à remplir objet par objet)
      </button>
    </div>
  );
};

/** Regroupe les lignes d'un template par caisse (une carte par caisse) */
const groupItems = (items = []) => {
  const map = new Map();
  items.forEach((it) => {
    const n = crateNum(it.target_crate);
    if (!map.has(n))
      map.set(n, {
        key: newKey(),
        crate: n > 0 ? String(n) : "",
        location: it.location || "",
        items: [],
      });
    const g = map.get(n);
    if (!g.location && it.location) g.location = it.location;
    if (!g.items.some((x) => norm(x) === norm(it.object_name)))
      g.items.push(it.object_name);
  });
  return [...map.values()].sort(
    (a, b) => (crateNum(a.crate) || 1e9) - (crateNum(b.crate) || 1e9),
  );
};

const TemplateManagerView = ({ onBack }) => {
  const [templates, setTemplates] = useState([]);
  const [allLocations, setAllLocations] = useState([]);
  const [stock, setStock] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState(null);
  const [templateName, setTemplateName] = useState("");
  const [templateCategory, setTemplateCategory] = useState("");
  const [showAllLocations, setShowAllLocations] = useState(false);
  const [refCategories, setRefCategories] = useState([]);
  const [newCategory, setNewCategory] = useState("");
  const [crates, setCrates] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [collapsed, setCollapsed] = useState({});
  // Liste des kits : caisses dépliées (clé « idKit-numCaisse »)
  const [openCrates, setOpenCrates] = useState({});
  const [loading, setLoading] = useState(false);

  const fetchData = async () => {
    const { data: tplData } = await supabase
      .from("event_templates")
      .select("*, items:event_template_items(*)");
    if (tplData) setTemplates(tplData);

    fetchPlaceCategories().then(setRefCategories);

    // Lieux avec leurs catégories (repli sur le nom seul si la colonne n'existe pas encore)
    let { data: locsData, error: locsError } = await supabase
      .from("locations")
      .select("name, categories");
    if (locsError)
      ({ data: locsData } = await supabase.from("locations").select("name"));
    if (locsData) {
      const byName = new Map();
      locsData.forEach((l) => {
        const name = l.name?.toUpperCase().trim();
        if (!name) return;
        const cats = Array.isArray(l.categories) ? l.categories : [];
        const prev = byName.get(name) || [];
        byName.set(name, [...new Set([...prev, ...cats])]);
      });
      setAllLocations(
        [...byName.entries()]
          .map(([name, categories]) => ({ name, categories }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    }

    const { data: objsData } = await supabase
      .from("objects")
      .select("id, name, crate, quantity")
      .order("name");
    if (objsData) setStock(objsData.filter((o) => o.name));
  };

  useEffect(() => {
    fetchData();
  }, []);

  /** Noms des objets actuellement rangés dans une caisse du stock */
  const stockNamesIn = (n) => {
    const names = [];
    stock.forEach((o) => {
      if (
        crateNum(o.crate) === n &&
        !names.some((x) => norm(x) === norm(o.name))
      )
        names.push(o.name);
    });
    return names;
  };

  // Catégories de lieux connues, et lieux proposés selon la catégorie du kit
  // Même référentiel que la page des lieux
  const locationCategories = mergeCategories(
    refCategories,
    allLocations.flatMap((l) => l.categories),
  );

  const addCategory = async () => {
    const name = newCategory.trim();
    if (!name) return;
    const existing = locationCategories.find(
      (c) => c.toLowerCase() === name.toLowerCase(),
    );
    if (!existing) {
      await ensurePlaceCategories([name], locationCategories);
      setRefCategories((prev) => mergeCategories(prev, [name]));
    }
    setTemplateCategory(existing || name);
    setShowAllLocations(false);
    setNewCategory("");
  };
  const suggestedLocations = allLocations
    .filter(
      (l) =>
        showAllLocations ||
        !templateCategory ||
        l.categories.some((c) => norm(c) === norm(templateCategory)),
    )
    .map((l) => l.name);

  const resetForm = () => {
    setShowForm(false);
    setEditingTemplateId(null);
    setTemplateName("");
    setTemplateCategory("");
    setShowAllLocations(false);
    setCrates([]);
    setPickerOpen(true);
    setCollapsed({});
  };

  const handleEdit = (tpl) => {
    setEditingTemplateId(tpl.id);
    setTemplateName(tpl.name);
    setTemplateCategory(tpl.category || "");
    setShowAllLocations(false);
    setCrates(groupItems(tpl.items));
    setPickerOpen(false);
    setCollapsed({});
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const updateCrate = (key, patch) =>
    setCrates((prev) =>
      prev.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    );

  // empty = caisse vide (le vrac sans contenu, à remplir à la main)
  const addCrate = (n, empty = false) => {
    if (crates.some((c) => crateNum(c.crate) === n)) {
      alert(`${crateTitle(n)} est déjà dans ce kit.`);
      return;
    }
    setCrates((prev) => [
      ...prev,
      {
        key: newKey(),
        crate: n > 0 ? String(n) : "",
        location: "",
        // Une vraie caisse arrive avec tout son contenu actuel
        items: empty ? [] : stockNamesIn(n),
      },
    ]);
    setPickerOpen(false);
  };

  const handleSave = async () => {
    if (!templateName.trim()) return alert("Donnez un nom au kit.");
    const nums = crates.map((c) => crateNum(c.crate));
    if (new Set(nums).size !== nums.length)
      return alert("Une même caisse apparaît deux fois dans le kit.");

    setLoading(true);
    try {
      let tplId = editingTemplateId;
      let oldItemIds = [];
      if (editingTemplateId) {
        const { error } = await supabase
          .from("event_templates")
          .update({
            name: templateName.trim(),
            category: templateCategory || null,
          })
          .eq("id", editingTemplateId);
        if (error) throw error;
        const { data: oldItems, error: readError } = await supabase
          .from("event_template_items")
          .select("id")
          .eq("template_id", editingTemplateId);
        if (readError) throw readError;
        oldItemIds = (oldItems || []).map((i) => i.id);
      } else {
        const { data, error } = await supabase
          .from("event_templates")
          .insert([
            { name: templateName.trim(), category: templateCategory || null },
          ])
          .select()
          .single();
        if (error) throw error;
        tplId = data.id;
      }

      const rows = crates.flatMap((c) =>
        c.items.map((name) => ({
          template_id: tplId,
          object_name: name,
          target_crate: crateNum(c.crate) || null,
          location: c.location?.trim() || null,
          quantity: 1,
        })),
      );
      // On ajoute d'abord le nouveau contenu, puis on supprime l'ancien :
      // en cas de refus, le kit existant reste intact.
      if (rows.length > 0) {
        const { error } = await supabase
          .from("event_template_items")
          .insert(rows);
        if (error) throw error;
      }
      if (oldItemIds.length > 0) {
        const { error } = await supabase
          .from("event_template_items")
          .delete()
          .in("id", oldItemIds);
        if (error) throw error;
      }
      resetForm();
      fetchData();
    } catch (err) {
      alert(`Erreur lors de l'enregistrement du kit : ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const totalObjects = crates.reduce((acc, c) => acc + c.items.length, 0);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 text-left">
      <div className="flex flex-wrap items-center gap-4 mb-8">
        <button
          onClick={onBack}
          className="p-2 hover:bg-slate-100 rounded-full transition-colors"
        >
          <ArrowLeft />
        </button>
        <h2 className="text-2xl font-black uppercase italic tracking-tighter text-slate-800">
          Templates de Kits
        </h2>
        {!showForm && (
          <button
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="ml-auto bg-blue-600 text-white px-6 py-3 rounded-2xl font-black text-xs uppercase shadow-lg hover:scale-105 transition-all"
          >
            + Nouveau Kit
          </button>
        )}
      </div>

      {showForm && (
        <div className="bg-white p-4 sm:p-6 md:p-8 rounded-[2.5rem] border-2 border-blue-100 mb-10 space-y-6 shadow-xl animate-in fade-in slide-in-from-top-4">
          <input
            placeholder="NOM DU KIT..."
            className="w-full p-5 bg-slate-50 border-none rounded-3xl font-black text-xl outline-none focus:ring-2 focus:ring-blue-500"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
          />

          {/* CATÉGORIE DU KIT : filtre les lieux proposés */}
          <div className="space-y-2 px-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Catégorie du kit
            </p>
            <div className="flex flex-wrap gap-2">
              {["", ...locationCategories].map((cat) => (
                <button
                  key={cat || "_none"}
                  type="button"
                  onClick={() => {
                    setTemplateCategory(cat);
                    setShowAllLocations(false);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all ${
                    templateCategory === cat
                      ? "bg-indigo-600 text-white"
                      : "bg-white text-slate-400 border border-slate-200"
                  }`}
                >
                  {cat || "Aucune"}
                </button>
              ))}
              <div className="flex items-center gap-1 bg-white border border-dashed border-slate-300 rounded-xl pl-3 pr-1">
                <input
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCategory();
                    }
                  }}
                  placeholder="Nouvelle catégorie…"
                  className="w-36 py-1.5 bg-transparent text-[11px] font-bold outline-none"
                />
                <button
                  type="button"
                  onClick={addCategory}
                  disabled={!newCategory.trim()}
                  className="p-1 text-indigo-600 disabled:text-slate-300"
                  title="Créer la catégorie"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 px-2">
            Ajoutez les caisses du kit : leur contenu actuel est repris
            automatiquement. Retirez les objets qui ne partent pas ; le détail
            reste ajustable ensuite dans l'événement.
          </p>

          <div className="space-y-4">
            {crates.map((c) => {
              const n = crateNum(c.crate);
              const inStock = n > 0 ? stockNamesIn(n) : [];
              const removed = inStock.filter(
                (name) => !c.items.some((x) => norm(x) === norm(name)),
              );
              const isCollapsed = !!collapsed[c.key];
              return (
                <div
                  key={c.key}
                  className="bg-slate-50 rounded-[2rem] border border-slate-100"
                >
                  {/* EN-TÊTE DE CAISSE */}
                  <div className="p-4 flex items-center gap-3">
                    <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-xl shrink-0">
                      <Box size={18} />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsed((p) => ({ ...p, [c.key]: !isCollapsed }))
                      }
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="font-black text-slate-800 uppercase tracking-tight truncate">
                        {crateTitle(n)}
                      </p>
                      <p className="text-[10px] font-bold uppercase text-slate-400 truncate">
                        {c.items.length} objet(s)
                        {c.location ? ` · ${c.location}` : " · lieu non défini"}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsed((p) => ({ ...p, [c.key]: !isCollapsed }))
                      }
                      className="p-2 text-slate-400"
                    >
                      {isCollapsed ? (
                        <ChevronDown size={18} />
                      ) : (
                        <ChevronUp size={18} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          c.items.length === 0 ||
                          window.confirm(`Retirer ${crateTitle(n)} du kit ?`)
                        )
                          setCrates((prev) =>
                            prev.filter((x) => x.key !== c.key),
                          );
                      }}
                      className="p-2 text-slate-300 hover:text-red-500"
                      title="Retirer la caisse du kit"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>

                  {!isCollapsed && (
                    <div className="px-4 pb-4 space-y-4">
                      {/* LIEU */}
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-[9px] font-black uppercase text-slate-400 ml-1">
                          <MapPin size={10} /> Lieu d'affectation
                        </label>
                        <input
                          placeholder="Saisir lieu..."
                          className="w-full p-3 bg-white rounded-xl font-bold text-sm border-2 border-slate-100 outline-none focus:border-blue-400"
                          value={c.location}
                          onChange={(e) =>
                            updateCrate(c.key, { location: e.target.value })
                          }
                        />
                        {suggestedLocations.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {suggestedLocations.map((loc) => (
                              <button
                                key={loc}
                                type="button"
                                onClick={() =>
                                  updateCrate(c.key, { location: loc })
                                }
                                className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${
                                  c.location === loc
                                    ? "bg-blue-600 text-white"
                                    : "bg-white text-slate-400 border border-slate-200"
                                }`}
                              >
                                {loc}
                              </button>
                            ))}
                          </div>
                        )}
                        {templateCategory && (
                          <button
                            type="button"
                            onClick={() => setShowAllLocations((v) => !v)}
                            className="text-[9px] font-black uppercase text-indigo-500 underline ml-1"
                          >
                            {showAllLocations
                              ? `Seulement les lieux « ${templateCategory} »`
                              : "Voir tous les lieux"}
                          </button>
                        )}
                        {templateCategory &&
                          !showAllLocations &&
                          suggestedLocations.length === 0 && (
                            <p className="text-[11px] text-slate-400 italic ml-1">
                              Aucun lieu dans la catégorie « {templateCategory}{" "}
                              ».
                            </p>
                          )}
                      </div>

                      {/* OBJETS DE LA CAISSE */}
                      <div className="space-y-2">
                        <p className="text-[9px] font-black uppercase text-slate-400 ml-1">
                          Objets du kit
                        </p>
                        {c.items.length === 0 && (
                          <p className="text-xs text-slate-400 italic ml-1">
                            Aucun objet pour cette caisse.
                          </p>
                        )}
                        {c.items.map((name) => {
                          const fromElsewhere =
                            n > 0 &&
                            !inStock.some((x) => norm(x) === norm(name));
                          return (
                            <div
                              key={name}
                              className="flex items-center justify-between gap-2 p-3 bg-white rounded-xl border border-slate-100"
                            >
                              <span className="min-w-0 text-sm font-bold text-slate-700 break-words">
                                {name}
                                {fromElsewhere && (
                                  <span className="ml-2 text-[9px] font-black uppercase text-amber-500">
                                    ajouté
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCrate(c.key, {
                                    items: c.items.filter((x) => x !== name),
                                  })
                                }
                                className="p-1.5 text-slate-300 hover:text-red-500 shrink-0"
                                title="Retirer du kit"
                              >
                                <X size={16} />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* OBJETS RETIRÉS (rétablissables) */}
                      {removed.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between ml-1">
                            <p className="text-[9px] font-black uppercase text-slate-400">
                              Retirés du kit ({removed.length})
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                updateCrate(c.key, {
                                  items: [...c.items, ...removed],
                                })
                              }
                              className="text-[9px] font-black uppercase text-blue-600 flex items-center gap-1"
                            >
                              <RotateCcw size={10} /> Tout remettre
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {removed.map((name) => (
                              <button
                                key={name}
                                type="button"
                                onClick={() =>
                                  updateCrate(c.key, {
                                    items: [...c.items, name],
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 line-through decoration-slate-300 bg-white border border-dashed border-slate-200 hover:text-blue-600 hover:no-underline flex items-center gap-1"
                                title="Remettre dans le kit"
                              >
                                <Plus size={12} /> {name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <ObjectSearchInput
                        objects={stock}
                        exclude={c.items}
                        onPick={(o) =>
                          updateCrate(c.key, { items: [...c.items, o.name] })
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}

            {/* AJOUT D'UNE CAISSE */}
            {pickerOpen ? (
              <CratePicker
                stock={stock}
                usedCrates={crates.map((c) => crateNum(c.crate))}
                onAdd={addCrate}
                onClose={crates.length > 0 ? () => setPickerOpen(false) : null}
              />
            ) : (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="w-full py-4 border-2 border-dashed border-indigo-200 rounded-2xl text-indigo-500 font-black text-[10px] uppercase flex items-center justify-center gap-2"
              >
                <Plus size={16} /> Ajouter une caisse
              </button>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              onClick={resetForm}
              className="flex-1 py-4 bg-slate-100 text-slate-500 rounded-2xl font-black uppercase text-xs"
            >
              Annuler
            </button>
            <button
              onClick={handleSave}
              disabled={loading}
              className="flex-[2] py-4 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-2 hover:bg-blue-600 transition-all disabled:opacity-50"
            >
              {loading
                ? "Enregistrement..."
                : `Sauvegarder (${crates.length} caisse(s), ${totalObjects} objet(s))`}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {templates.map((tpl) => {
          const groups = groupItems(tpl.items);
          const keyOf = (g) => `${tpl.id}-${crateNum(g.crate)}`;
          const allOpen =
            groups.length > 0 && groups.every((g) => openCrates[keyOf(g)]);
          const toggleAll = () =>
            setOpenCrates((prev) => {
              const next = { ...prev };
              groups.forEach((g) => {
                next[keyOf(g)] = !allOpen;
              });
              return next;
            });
          return (
            <div
              key={tpl.id}
              className="bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-md transition-all text-left"
            >
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl shrink-0">
                    <Package size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-lg text-slate-800 uppercase tracking-tighter truncate">
                      {tpl.name}
                    </h3>
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {tpl.category && (
                        <span className="mr-1.5 px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-500">
                          {tpl.category}
                        </span>
                      )}
                      {groups.length} caisse(s) · {tpl.items?.length || 0}{" "}
                      objet(s)
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {groups.length > 0 && (
                    <button
                      onClick={toggleAll}
                      className="p-2 bg-slate-100 text-slate-400 hover:text-indigo-600 rounded-lg"
                      title={
                        allOpen
                          ? "Réduire le contenu des caisses"
                          : "Afficher le contenu des caisses"
                      }
                    >
                      {allOpen ? (
                        <ChevronUp size={16} />
                      ) : (
                        <ChevronDown size={16} />
                      )}
                    </button>
                  )}
                  <button
                    onClick={() => handleEdit(tpl)}
                    className="p-2 bg-slate-100 text-slate-400 hover:text-blue-600 rounded-lg"
                    title="Modifier"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    onClick={async () => {
                      if (
                        window.confirm(`Supprimer le kit « ${tpl.name} » ?`)
                      ) {
                        await supabase
                          .from("event_templates")
                          .delete()
                          .eq("id", tpl.id);
                        fetchData();
                      }
                    }}
                    className="p-2 bg-slate-100 text-slate-400 hover:text-red-500 rounded-lg"
                    title="Supprimer"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {groups.map((g) => {
                  const k = keyOf(g);
                  const open = !!openCrates[k];
                  return (
                    <div key={k} className="bg-slate-50 rounded-xl">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCrates((prev) => ({ ...prev, [k]: !open }))
                        }
                        className="w-full p-3 flex items-center justify-between gap-2 text-left"
                      >
                        <span className="flex items-center gap-1.5 text-xs font-black uppercase text-slate-700 min-w-0">
                          <Box size={12} className="text-indigo-500 shrink-0" />
                          <span className="truncate">
                            {crateTitle(crateNum(g.crate))}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400 normal-case shrink-0">
                            · {g.items.length} objet(s)
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="flex items-center gap-1 text-[9px] font-black uppercase bg-white px-2 py-1 rounded-lg border border-slate-200 text-slate-400">
                            <MapPin size={10} /> {g.location || "Vrac"}
                          </span>
                          {open ? (
                            <ChevronUp size={14} className="text-slate-300" />
                          ) : (
                            <ChevronDown size={14} className="text-slate-300" />
                          )}
                        </span>
                      </button>
                      {open && (
                        <p className="px-3 pb-3 -mt-1 text-[11px] font-bold text-slate-500">
                          {g.items.join(" · ")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default TemplateManagerView;
