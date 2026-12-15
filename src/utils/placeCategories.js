import { supabase } from '../api/supabase';

/**
 * Référentiel commun des catégories de lieux (table place_categories),
 * partagé entre la page des lieux et les templates.
 */
const norm = (s) => (s || '').trim().toLowerCase();

export const fetchPlaceCategories = async () => {
  const { data, error } = await supabase
    .from('place_categories')
    .select('name')
    .order('name');
  if (error) {
    console.warn('Catégories de lieux indisponibles :', error.message);
    return [];
  }
  return (data || []).map((c) => c.name).filter(Boolean);
};

/** Enregistre dans le référentiel les catégories qui n'y sont pas encore */
export const ensurePlaceCategories = async (names = [], known = []) => {
  const missing = [
    ...new Map(
      names
        .map((n) => (n || '').trim())
        .filter((n) => n && !known.some((k) => norm(k) === norm(n)))
        .map((n) => [norm(n), n])
    ).values(),
  ];
  if (missing.length === 0) return;
  const { error } = await supabase
    .from('place_categories')
    .upsert(
      missing.map((name) => ({ name })),
      { onConflict: 'name', ignoreDuplicates: true }
    );
  if (error) console.warn('Catégorie non enregistrée :', error.message);
};

/** Union triée sans doublon (insensible à la casse) */
export const mergeCategories = (...lists) => {
  const map = new Map();
  lists.flat().forEach((n) => {
    const t = (n || '').trim();
    if (t && !map.has(norm(t))) map.set(norm(t), t);
  });
  return [...map.values()].sort((a, b) => a.localeCompare(b));
};
