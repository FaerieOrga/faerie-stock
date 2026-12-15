import React, { useState, useEffect, useMemo } from "react";
import {
  Package,
  MapPin,
  Box,
  Plus,
  Trash2,
  Search,
  ArrowRight,
  CheckCircle2,
  X,
  ChevronRight,
  Check,
  Info,
  ListFilter,
  Eye,
  Settings,
  ClipboardList,
  Calendar,
  Layout,
  ArrowLeftRight,
  LogOut,
  CheckCircle,
  Loader2,
  Lock,
  Users,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Printer,
  CheckCheck,
  EyeOff,
} from "lucide-react";
import { supabase } from "../../api/supabase";
import { logCrateMoves } from "../../utils/crateHistory";

const EventLogisticsView = ({
  selectedEvent,
  objects = [], // Table globale objects
  onBack,
  fetchData,
}) => {
  const [activeTab, setActiveTab] = useState("visualisation");
  const [locations, setLocations] = useState([]);
  const [allGlobalLieux, setAllGlobalLieux] = useState([]);
  const [allGlobalCrates, setAllGlobalCrates] = useState([]);
  const [crates, setCrates] = useState([]);
  const [eventItems, setEventItems] = useState([]);
  // IDs des caisses occupées par d'autres événements aux mêmes dates
  const [occupiedCrateIdsAtDates, setOccupiedCrateIdsAtDates] = useState([]);
  // Caisses prises par d'autres événements aux mêmes dates (par numéro)
  const [occupiedCrateNumbers, setOccupiedCrateNumbers] = useState([]);
  // Objets indisponibles aux dates de l'événement : { [objectId]: libellé }
  const [unavailableObjects, setUnavailableObjects] = useState({});
  const [occupiedCrateEvents, setOccupiedCrateEvents] = useState({});

  const [isEventValidated, setIsEventValidated] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [allStaff, setAllStaff] = useState([]);

  // États UI
  const [searchInCrateModal, setSearchInCrateModal] = useState("");
  const [searchCrateOrObject, setSearchCrateOrObject] = useState("");
  const [searchStock, setSearchStock] = useState("");
  const [showAddObjectResults, setShowAddObjectResults] = useState(false);
  const [showAvailableStock, setShowAvailableStock] = useState(false);
  const [selectedLocId, setSelectedLocId] = useState(null);

  const [isLocModalOpen, setIsLocModalOpen] = useState(false);
  const [isCrateModalOpen, setIsCrateModalOpen] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");

  const [pendingCrate, setPendingCrate] = useState(null);
  const [selectedObjectIds, setSelectedObjectIds] = useState([]);
  const [repliSelection, setRepliSelection] = useState({});
  // Repli du contenu des caisses (partagé Visualisation / Config) et de l'inventaire
  const [collapsedCrates, setCollapsedCrates] = useState({});
  const [inventoryCollapsed, setInventoryCollapsed] = useState(false);
  const allCratesCollapsed =
    crates.length > 0 && crates.every((c) => collapsedCrates[c.id]);
  const toggleAllCrates = () => {
    const next = {};
    crates.forEach((c) => {
      next[c.id] = !allCratesCollapsed;
    });
    setCollapsedCrates(next);
  };
  const toggleCrate = (id) =>
    setCollapsedCrates((prev) => ({ ...prev, [id]: !prev[id] }));
  // Filtre de la Visualisation : surligne les objets et n'ouvre que leurs caisses
  const [vizQuery, setVizQuery] = useState("");
  const vizTerms = vizQuery
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const itemMatchesViz = (item) =>
    vizTerms.length > 0 &&
    vizTerms.some((t) => (item.objects?.name || "").toLowerCase().includes(t));
  const crateHasVizMatch = (crateId) =>
    eventItems.some((i) => i.crate_id === crateId && itemMatchesViz(i));
  const vizMatchCount = eventItems.filter(
    (i) => i.crate_id && itemMatchesViz(i),
  ).length;
  useEffect(() => {
    if (vizTerms.length === 0) {
      setCollapsedCrates({});
      return;
    }
    const next = {};
    crates.forEach((c) => {
      next[c.id] = !crateHasVizMatch(c.id);
    });
    setCollapsedCrates(next);
  }, [vizQuery]);

  const CollapseAllButton = () =>
    crates.length > 0 ? (
      <button
        type="button"
        onClick={toggleAllCrates}
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border text-[10px] font-black uppercase text-slate-500 hover:text-indigo-600"
      >
        {allCratesCollapsed ? (
          <ChevronDown size={14} />
        ) : (
          <ChevronUp size={14} />
        )}
        {allCratesCollapsed ? "Tout déplier" : "Tout replier"}
      </button>
    ) : null;

  // 1. CHARGEMENT GLOBAL
  const loadAllData = async () => {
    if (!selectedEvent) return;
    try {
      // Étape A : Trouver les événements qui chevauchent les dates de l'événement actuel
      // Logique : (StartA <= EndB) AND (EndA >= StartB)
      // (sans date de fin, un événement dure le jour de son début)
      const day = (d) => (d ? String(d).slice(0, 10) : null);
      const myStart = day(selectedEvent.start_date);
      const myEnd = day(selectedEvent.end_date) || myStart;
      const { data: allEvents } = await supabase
        .from("events")
        .select("id, name, start_date, end_date")
        .neq("id", selectedEvent.id);
      const overlappingEvents = myStart
        ? (allEvents || []).filter((e) => {
            const s = day(e.start_date);
            if (!s) return false;
            const en = day(e.end_date) || s;
            return s <= myEnd && en >= myStart;
          })
        : [];

      const eventIds = overlappingEvents.map((e) => e.id);
      const eventNameById = new Map(
        overlappingEvents.map((e) => [e.id, e.name]),
      );

      // Étape B : Charger le reste des données en parallèle
      const [
        resStaff,
        resEventLocs,
        resGlobalLocs,
        resGlobalCrates,
        resCrates,
        resItems,
        resEventStatus,
        resOccupiedCrates,
        resOtherItems,
        resRentals,
      ] = await Promise.all([
        supabase.from("staff").select("*").order("name"),
        supabase
          .from("event_locations")
          .select("*")
          .eq("event_id", selectedEvent.id),
        supabase.from("locations").select("id, name").order("name"),
        supabase
          .from("crates")
          .select("*")
          .order("crate_number", { ascending: true }),
        supabase
          .from("event_crates")
          .select("*")
          .eq("event_id", selectedEvent.id),
        supabase
          .from("event_objects")
          .select(`*, objects(*)`)
          .eq("event_id", selectedEvent.id),
        supabase
          .from("events")
          .select("is_logistics_validated")
          .eq("id", selectedEvent.id)
          .single(),
        // On récupère les caisses utilisées uniquement par les événements en conflit de date
        eventIds.length > 0
          ? supabase
              .from("event_crates")
              .select("original_crate_id, crate_label, event_id")
              .in("event_id", eventIds)
          : Promise.resolve({ data: [] }),
        // Objets déjà pris par ces autres événements
        eventIds.length > 0
          ? supabase
              .from("event_objects")
              .select("object_id, event_id")
              .in("event_id", eventIds)
          : Promise.resolve({ data: [] }),
        // Locations actives (filtrées par date ensuite)
        supabase
          .from("rental_requests")
          .select(
            "id, status, start_date, end_date, rental_items(object_id, quantity)",
          )
          .in("status", ["pending", "approved", "ongoing"]),
      ]);

      setAllStaff(resStaff.data || []);
      // Lieux triés par nom : l'ordre ne change pas après une modification
      setLocations(
        [...(resEventLocs.data || [])].sort((a, b) =>
          (a.event_specific_name || "").localeCompare(
            b.event_specific_name || "",
            "fr",
            { sensitivity: "base" },
          ),
        ),
      );
      setAllGlobalLieux(resGlobalLocs.data || []);
      setAllGlobalCrates(resGlobalCrates.data || []);
      setCrates(resCrates.data || []);
      // Ordre stable (par nom) : une ligne modifiée ne change pas de place
      setEventItems(
        [...(resItems.data || [])].sort(
          (a, b) =>
            (a.objects?.name || "").localeCompare(b.objects?.name || "") ||
            String(a.id).localeCompare(String(b.id)),
        ),
      );
      setIsEventValidated(resEventStatus.data?.is_logistics_validated || false);

      const occupiedIds =
        resOccupiedCrates.data?.map((c) => c.original_crate_id) || [];
      setOccupiedCrateIdsAtDates(occupiedIds);
      const globalById = new Map(
        (resGlobalCrates.data || []).map((g) => [g.id, Number(g.crate_number)]),
      );
      const crateEvents = {};
      (resOccupiedCrates.data || []).forEach((c) => {
        let n = globalById.get(c.original_crate_id);
        if (n === undefined) {
          const parsed = parseInt(
            (c.crate_label || "").replace(/\D+/g, ""),
            10,
          );
          n = Number.isNaN(parsed) ? null : parsed;
        }
        if (n !== null && n > 0)
          crateEvents[n] =
            eventNameById.get(c.event_id) || "un autre événement";
      });
      setOccupiedCrateEvents(crateEvents);
      setOccupiedCrateNumbers(Object.keys(crateEvents).map(Number));

      // Objets indisponibles : pris par un autre événement, ou loués sur la période
      const unavailable = {};
      (resOtherItems.data || []).forEach((eo) => {
        unavailable[eo.object_id] =
          `Événement « ${eventNameById.get(eo.event_id) || "?"} »`;
      });
      if (myStart) {
        (resRentals.data || []).forEach((r) => {
          const s = day(r.start_date);
          const en = day(r.end_date) || s;
          if (!s || !(s <= myEnd && en >= myStart)) return;
          (r.rental_items || []).forEach((ri) => {
            if (unavailable[ri.object_id]) return;
            const q = Number(ri.quantity) || 1;
            unavailable[ri.object_id] =
              `Location (${q} réservé${q > 1 ? "s" : ""})`;
          });
        });
      }
      setUnavailableObjects(unavailable);

      if (resEventLocs.data?.length === 0 && activeTab === "visualisation")
        setActiveTab("config");
      if (resEventLocs.data?.length > 0 && selectedLocId === null)
        setSelectedLocId(resEventLocs.data[0].id);
    } catch (error) {
      console.error("Erreur chargement:", error);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [selectedEvent]);

  // 2. FILTRAGES
  const unassignedStock = useMemo(() => {
    const eventObjectIds = eventItems.map((ei) => ei.object_id);
    return objects.filter((obj) => !eventObjectIds.includes(obj.id));
  }, [objects, eventItems]);

  const availableGlobalLieux = useMemo(() => {
    // Exclut les lieux déjà dans l'événement : par identifiant, ou par nom
    // (les lieux créés depuis un template n'ont que leur nom)
    const norm = (s) => (s || "").trim().toLowerCase();
    const currentLocIds = locations.map((loc) => loc.location_id);
    const currentNames = new Set(
      locations.map((loc) => norm(loc.event_specific_name)),
    );
    return allGlobalLieux.filter(
      (gl) =>
        !currentLocIds.includes(gl.id) && !currentNames.has(norm(gl.name)),
    );
  }, [allGlobalLieux, locations]);

  const filteredCrates = useMemo(() => {
    let result = crates;
    if (!searchCrateOrObject && selectedLocId)
      result = result.filter((c) => c.location_id === selectedLocId);
    return result;
  }, [crates, selectedLocId, searchCrateOrObject]);

  // Événement qui occupe déjà cette caisse aux mêmes dates (sinon null)
  const isOccupiedNumber = (gc) =>
    occupiedCrateEvents[Number(gc.crate_number)] ||
    (occupiedCrateIdsAtDates.includes(gc.id) ? "un autre événement" : null);

  const filteredModalCrates = useMemo(() => {
    const currentCrateIdsInThisEvent = crates.map((c) => c.original_crate_id);
    // Numéros des caisses déjà dans l'événement (les caisses venues d'un
    // template n'ont que leur libellé « Caisse 12 », sans lien vers le stock)
    const currentCrateNumbers = new Set(
      crates
        .map((c) => {
          const g = allGlobalCrates.find((gc) => gc.id === c.original_crate_id);
          if (g) return Number(g.crate_number);
          const n = parseInt((c.crate_label || "").replace(/\D+/g, ""), 10);
          return Number.isNaN(n) ? null : n;
        })
        .filter((n) => n !== null && n > 0),
    );

    // 1. On filtre les caisses réelles de la base
    const filteredRealCrates = allGlobalCrates
      .filter((gc) => {
        const isNotAlreadyInEvent =
          !currentCrateIdsInThisEvent.includes(gc.id) &&
          !currentCrateNumbers.has(Number(gc.crate_number));
        const matchesSearch =
          !searchInCrateModal ||
          gc.crate_number?.toString().includes(searchInCrateModal);

        return isNotAlreadyInEvent && matchesSearch;
      })
      .map((gc) => ({ ...gc, occupiedBy: isOccupiedNumber(gc) }))
      .sort((a, b) => (a.occupiedBy ? 1 : 0) - (b.occupiedBy ? 1 : 0));

    // 2. On crée une caisse virtuelle "VRAC" (Caisse #0)
    const vracCrate = {
      id: "vrac-virtual", // ID unique pour React
      crate_number: 0,
      crate_label: "VRAC / ZONE DE TRI",
      is_virtual: true,
    };

    // 3. On l'ajoute au début de la liste si elle correspond à la recherche
    const showVrac =
      !searchInCrateModal ||
      "0".includes(searchInCrateModal) ||
      "vrac".includes(searchInCrateModal.toLowerCase());

    return showVrac ? [vracCrate, ...filteredRealCrates] : filteredRealCrates;
  }, [
    allGlobalCrates,
    crates,
    occupiedCrateIdsAtDates,
    occupiedCrateEvents,
    searchInCrateModal,
  ]);

  // 3. LOGIQUE DES MOUVEMENTS (AVEC TRI PAR CAISSE D'ORIGINE)
  const movements = useMemo(() => {
    const usedCrateGlobalIds = crates.map((ec) => ec.original_crate_id);
    const availableRepliCrates = allGlobalCrates.filter(
      (gc) => !usedCrateGlobalIds.includes(gc.id),
    );

    const sortByOrigin = (a, b) => {
      if (a.origin === "Vrac") return -1;
      if (b.origin === "Vrac") return 1;
      return parseInt(a.origin) - parseInt(b.origin);
    };

    const incoming = eventItems
      .map((item) => ({
        ...item,
        origin: item.objects?.crate || "Vrac",
        targetCrate: crates.find((c) => c.id === item.crate_id),
        targetLabel:
          crates.find((c) => c.id === item.crate_id)?.crate_label ||
          "À assigner",
        isDefault: !item.crate_id,
      }))
      .sort(sortByOrigin);

    const outgoing = [];
    crates.forEach((eventCrate) => {
      const globalCrate = allGlobalCrates.find(
        (gc) => gc.id === eventCrate.original_crate_id,
      );
      if (globalCrate) {
        objects
          .filter((obj) => obj.crate === globalCrate.crate_number)
          .forEach((obj) => {
            if (!eventItems.some((ei) => ei.object_id === obj.id)) {
              outgoing.push({
                id: obj.id,
                name: obj.name,
                origin: globalCrate.crate_number,
              });
            }
          });
      }
    });

    return {
      incoming,
      outgoing: outgoing.sort(sortByOrigin),
      availableRepliCrates,
    };
  }, [eventItems, crates, allGlobalCrates, objects]);

  // Responsables par lieu (colonne event_locations.staff_ids)
  const staffIdsOf = (loc) =>
    Array.isArray(loc?.staff_ids) ? loc.staff_ids.map(Number) : [];
  const locationsWithoutReferent = locations.filter(
    (l) => staffIdsOf(l).length === 0,
  );

  const updateLocationStaff = async (loc, ids) => {
    const unique = [...new Set(ids.map(Number))];
    // Affichage immédiat, puis enregistrement
    setLocations((prev) =>
      prev.map((l) => (l.id === loc.id ? { ...l, staff_ids: unique } : l)),
    );
    const { data, error } = await supabase
      .from("event_locations")
      .update({ staff_ids: unique })
      .eq("id", loc.id)
      .select("id, staff_ids");
    // Une mise à jour refusée par les règles d'accès ne renvoie pas d'erreur,
    // seulement aucune ligne : on le vérifie explicitement.
    if (error || !data || data.length === 0) {
      alert(
        error
          ? `Impossible d'enregistrer les responsables : ${error.message}`
          : "Les responsables n'ont pas été enregistrés : la base a refusé la modification (droits insuffisants sur event_locations).",
      );
      loadAllData();
      return;
    }
    setLocations((prev) =>
      prev.map((l) =>
        l.id === loc.id ? { ...l, staff_ids: data[0].staff_ids } : l,
      ),
    );
  };

  const isPreparationDone =
    movements.incoming.every((m) => m.is_prepared) && eventItems.length > 0;
  const isTransferReady = useMemo(() => {
    if (isEventValidated || isTransferring) return false;
    return isPreparationDone && locationsWithoutReferent.length === 0;
  }, [
    isPreparationDone,
    locationsWithoutReferent.length,
    isTransferring,
    isEventValidated,
  ]);

  // --- ACTIONS ---

  // --- SCÉNARIO PAR CAISSE + SORTIE D'OBJETS ---
  const [outsideCrate, setOutsideCrate] = useState("");
  const [movingId, setMovingId] = useState(null);

  // Provenance des objets après validation : lue dans l'historique des caisses
  const transferReason = `Transfert · ${selectedEvent.name}`;
  const [provenance, setProvenance] = useState({});
  useEffect(() => {
    if (!isEventValidated || eventItems.length === 0) {
      setProvenance({});
      return;
    }
    let alive = true;
    supabase
      .from("object_crate_history")
      .select("object_id, from_crate, created_at")
      .in(
        "object_id",
        eventItems.map((i) => i.object_id),
      )
      .eq("reason", transferReason)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (!alive) return;
        const map = {};
        (data || []).forEach((r) => {
          if (!(r.object_id in map))
            map[r.object_id] = Number(r.from_crate) || 0;
        });
        setProvenance(map);
      });
    return () => {
      alive = false;
    };
  }, [isEventValidated, eventItems, transferReason]);

  // Caisse d'où vient l'objet (null = inconnue)
  const originOf = (item) => {
    if (!isEventValidated) return Number(item.objects?.crate) || 0;
    return item.object_id in provenance ? provenance[item.object_id] : null;
  };

  const crateLabelOf = (n) => (Number(n) > 0 ? `Caisse ${n}` : "Vrac");
  const eventCrateNumber = (ec) => {
    const g = allGlobalCrates.find((gc) => gc.id === ec.original_crate_id);
    if (g) return Number(g.crate_number);
    const n = parseInt((ec.crate_label || "").replace(/\D+/g, ""), 10);
    return Number.isNaN(n) ? 0 : n;
  };

  /**
   * Export pour impression : un lieu par page (saut de page forcé),
   * chaque caisse avec son QR code (même lien que la partie Caisses),
   * son contenu, et les responsables du lieu.
   */
  const printEventSheets = () => {
    const esc = (v) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const fmt = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
    const dates =
      fmt(selectedEvent.start_date) +
      (selectedEvent.end_date &&
      selectedEvent.end_date !== selectedEvent.start_date
        ? ` au ${fmt(selectedEvent.end_date)}`
        : "");
    // Même lien que le QR code de la partie Caisses
    const qrSrc = (n) =>
      `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(
        `${window.location.origin}/?crate=${n}`,
      )}`;

    const pages = locations.map((loc) => {
      const staffNames = staffIdsOf(loc)
        .map((id) => allStaff.find((s) => Number(s.id) === id)?.name)
        .filter(Boolean);
      const locCrates = crates
        .filter((c) => c.location_id === loc.id)
        .sort((a, b) => eventCrateNumber(a) - eventCrateNumber(b));

      const cratesHtml = locCrates.length
        ? locCrates
            .map((crate) => {
              const n = eventCrateNumber(crate);
              const items = eventItems.filter((i) => i.crate_id === crate.id);
              const rows = items.length
                ? items
                    .map(
                      (i) => `<tr>
                        <td class="box">☐</td>
                        <td>${esc(i.objects?.name)}</td>
                        <td class="qty">${
                          Number(i.objects?.quantity) > 1
                            ? `×${esc(i.objects.quantity)}`
                            : ""
                        }</td>
                      </tr>`,
                    )
                    .join("")
                : `<tr><td colspan="3" class="empty">Caisse vide</td></tr>`;
              return `<div class="crate">
                <div class="qr">${
                  n > 0
                    ? `<img src="${qrSrc(n)}" alt="QR caisse ${n}" />`
                    : `<div class="noqr">VRAC</div>`
                }</div>
                <div class="content">
                  <h3>${esc(crate.crate_label)} <span>${items.length} objet(s)</span></h3>
                  <table>${rows}</table>
                </div>
              </div>`;
            })
            .join("")
        : `<p class="empty">Aucune caisse dans ce lieu.</p>`;

      return `<section class="page">
        <header>
          <p class="event">${esc(selectedEvent.name)}${dates ? ` · ${esc(dates)}` : ""}</p>
          <h1>${esc(loc.event_specific_name)}</h1>
          <p class="staff"><b>Responsable${staffNames.length > 1 ? "s" : ""} :</b> ${
            staffNames.length
              ? esc(staffNames.join(", "))
              : "<i>non affecté</i>"
          }</p>
        </header>
        ${cratesHtml}
      </section>`;
    });

    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8" />
      <title>${esc(selectedEvent.name)} · lieux et caisses</title>
      <style>
        @page { size: A4; margin: 14mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; }
        .page { break-after: page; page-break-after: always; }
        .page:last-child { break-after: auto; page-break-after: auto; }
        header { border-bottom: 3px solid #0f172a; padding-bottom: 8px; margin-bottom: 14px; }
        .event { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #64748b; }
        h1 { margin: 4px 0 6px; font-size: 28px; text-transform: uppercase; }
        .staff { margin: 0; font-size: 14px; }
        .crate { display: flex; gap: 14px; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 10px; margin-bottom: 10px; break-inside: avoid; page-break-inside: avoid; }
        .qr img, .noqr { width: 110px; height: 110px; }
        .noqr { display: flex; align-items: center; justify-content: center; border: 2px dashed #94a3b8; border-radius: 8px; font-weight: bold; color: #64748b; }
        .content { flex: 1; min-width: 0; }
        h3 { margin: 0 0 6px; font-size: 17px; text-transform: uppercase; }
        h3 span { font-size: 11px; color: #64748b; font-weight: normal; text-transform: none; margin-left: 6px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        td { padding: 3px 4px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
        td.box { width: 18px; color: #64748b; }
        td.qty { width: 44px; text-align: right; color: #475569; white-space: nowrap; }
        .empty { color: #94a3b8; font-style: italic; }
        .toolbar { position: sticky; top: 0; background: #f1f5f9; padding: 10px; text-align: center; margin-bottom: 10px; }
        .toolbar button { font-size: 14px; padding: 8px 18px; cursor: pointer; }
        @media print { .toolbar { display: none; } }
      </style></head><body>
      <div class="toolbar"><button onclick="window.print()">Imprimer</button></div>
      ${pages.join("")}
      <script>
        // Impression automatique une fois les QR codes chargés
        var imgs = Array.prototype.slice.call(document.images);
        Promise.all(imgs.map(function (im) {
          return im.complete ? null : new Promise(function (r) { im.onload = im.onerror = r; });
        })).then(function () { setTimeout(function () { window.print(); }, 200); });
      </script>
      </body></html>`;

    const win = window.open("", "_blank");
    if (!win) {
      alert(
        "La fenêtre d'impression a été bloquée par le navigateur : autorisez les fenêtres pop-up pour ce site.",
      );
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  /**
   * Sort un objet de sa caisse vers une autre caisse du stock (0 = vrac).
   * S'il fait partie de l'événement, il en est retiré.
   */
  const sortirObjet = async ({ objectId, name, fromCrate, eventItemId }) => {
    const answer = window.prompt(
      `Sortir « ${name} » de ${crateLabelOf(fromCrate)}.\nVers quelle caisse ? (0 ou vide = vrac)`,
      "",
    );
    if (answer === null) return;
    const n = answer.trim() === "" ? 0 : parseInt(answer, 10);
    if (Number.isNaN(n) || n < 0) return alert("Numéro de caisse invalide.");
    setMovingId(objectId);
    try {
      const { error } = await supabase
        .from("objects")
        .update({ crate: n })
        .eq("id", objectId);
      if (error) throw error;
      if (eventItemId) {
        const { error: delError } = await supabase
          .from("event_objects")
          .delete()
          .eq("id", eventItemId);
        if (delError) throw delError;
      }
      await logCrateMoves([
        {
          object_id: objectId,
          from_crate: fromCrate,
          to_crate: n,
          reason: `Sortie · ${selectedEvent.name}`,
        },
      ]);
      await loadAllData();
      if (fetchData) await fetchData();
    } catch (err) {
      alert(`Impossible de sortir l'objet : ${err.message}`);
    } finally {
      setMovingId(null);
    }
  };

  const handleRepliValidation = async (objectId) => {
    const targetCrateId = repliSelection[objectId];
    if (!targetCrateId) {
      alert("Choisissez une destination.");
      return;
    }
    const targetCrate = allGlobalCrates.find(
      (c) => c.id === parseInt(targetCrateId),
    );
    try {
      await supabase
        .from("objects")
        .update({ crate: targetCrate.crate_number })
        .eq("id", objectId);
      await loadAllData();
      if (fetchData) fetchData();
    } catch (e) {
      console.error(e);
    }
  };

  const confirmGlobalTransfer = async () => {
    if (
      !window.confirm(
        "Confirmer le transfert global ? Cela verrouillera la logistique.",
      )
    )
      return;
    setIsTransferring(true);
    try {
      // Numéro réel de la caisse cible : « Caisse 12 » → 12, « VRAC » → 0
      const historyRows = [];
      const updates = movements.incoming
        .filter((item) => item.targetCrate)
        .map((item) => {
          const parsed = parseInt(
            (item.targetCrate.crate_label || "").replace(/\D+/g, ""),
            10,
          );
          const n = Number.isNaN(parsed) ? 0 : parsed;
          // La caisse de provenance est conservée dans l'historique
          historyRows.push({
            object_id: item.object_id,
            from_crate: Number(item.objects?.crate) || 0,
            to_crate: n,
            reason: transferReason,
          });
          return supabase
            .from("objects")
            .update({ crate: n })
            .eq("id", item.object_id);
        });
      await logCrateMoves(historyRows);
      await Promise.all([
        ...updates,
        supabase
          .from("events")
          .update({ is_logistics_validated: true })
          .eq("id", selectedEvent.id),
      ]);
      alert("Stock réel mis à jour et logistique verrouillée.");
      await loadAllData();
    } catch (e) {
      console.error(e);
    } finally {
      setIsTransferring(false);
    }
  };

  // Coche / décoche d'un coup tous les objets d'une caisse
  const setCratePrepared = async (items, value) => {
    if (isEventValidated || items.length === 0) return;
    const ids = items.map((i) => i.id);
    const before = new Map(items.map((i) => [i.id, i.is_prepared]));
    setEventItems((prev) =>
      prev.map((i) => (ids.includes(i.id) ? { ...i, is_prepared: value } : i)),
    );
    const { error } = await supabase
      .from("event_objects")
      .update({ is_prepared: value })
      .in("id", ids);
    if (error) {
      alert(`Impossible d'enregistrer : ${error.message}`);
      setEventItems((prev) =>
        prev.map((i) =>
          before.has(i.id) ? { ...i, is_prepared: before.get(i.id) } : i,
        ),
      );
    }
  };

  const togglePreparedIn = async (item) => {
    if (isEventValidated) return;
    const next = !item.is_prepared;
    // Mise à jour immédiate à l'écran, sans attendre la base
    setEventItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, is_prepared: next } : i)),
    );
    const { error } = await supabase
      .from("event_objects")
      .update({ is_prepared: next })
      .eq("id", item.id);
    if (error) {
      alert(`Impossible d'enregistrer : ${error.message}`);
      setEventItems((prev) =>
        prev.map((i) =>
          i.id === item.id ? { ...i, is_prepared: item.is_prepared } : i,
        ),
      );
    }
  };

  const removeObjectFromEvent = async (item) => {
    if (isEventValidated || !window.confirm(`Supprimer l'objet ?`)) return;
    try {
      await supabase
        .from("objects")
        .update({ crate: null })
        .eq("id", item.object_id);
      await supabase.from("event_objects").delete().eq("id", item.id);
      loadAllData();
    } catch (e) {
      console.error(e);
    }
  };

  const handleCreateAndAddLocation = async () => {
    if (!newLocationName.trim()) return;
    const { data: gData } = await supabase
      .from("locations")
      .insert([{ name: newLocationName.trim() }])
      .select()
      .single();
    await supabase.from("event_locations").insert([
      {
        event_id: selectedEvent.id,
        event_specific_name: gData.name,
        location_id: gData.id,
      },
    ]);
    setIsLocModalOpen(false);
    setNewLocationName("");
    loadAllData();
  };

  const startAssignCrate = (globalCrate) => {
    const stockIds = objects
      .filter(
        (o) =>
          o.crate === globalCrate.crate_number &&
          !eventItems.some((ei) => ei.object_id === o.id) &&
          // Les objets indisponibles aux dates ne sont pas pré-cochés
          !unavailableObjects[o.id],
      )
      .map((o) => o.id);
    setPendingCrate(globalCrate);
    setSelectedObjectIds(stockIds);
  };

  const confirmAssignCrate = async () => {
    try {
      // 1. Déterminer si on importe le VRAC virtuel
      const isVrac = pendingCrate.id === "vrac-virtual";

      // 2. Préparer les données de la caisse pour Supabase
      const crateToInsert = {
        event_id: selectedEvent.id,
        location_id: selectedLocId,
        crate_label: isVrac ? "VRAC" : `Caisse ${pendingCrate.crate_number}`,
        // On met null si c'est du vrac, sinon l'ID réel de la caisse
        original_crate_id: isVrac ? null : pendingCrate.id,
      };

      const { data: newCrate, error: crateError } = await supabase
        .from("event_crates")
        .insert([crateToInsert])
        .select()
        .single();

      if (crateError) throw crateError;
      if (!newCrate)
        throw new Error("La caisse d'événement n'a pas pu être créée.");

      // 3. Insérer les objets sélectionnés liés à cette caisse
      if (selectedObjectIds.length > 0) {
        const objectsToInsert = selectedObjectIds.map((id) => ({
          event_id: selectedEvent.id,
          object_id: id,
          crate_id: newCrate.id, // Utilise l'ID de la ligne créée juste au-dessus
          is_prepared: false,
        }));

        const { error: objectsError } = await supabase
          .from("event_objects")
          .insert(objectsToInsert);

        if (objectsError) throw objectsError;
      }

      // 4. Nettoyage de l'interface et rechargement
      setIsCrateModalOpen(false);
      setPendingCrate(null);
      setSelectedObjectIds([]); // Vide la sélection pour le prochain import
      await loadAllData();
    } catch (error) {
      console.error("Erreur détaillée lors de l'import :", error);
      alert(`Erreur d'importation : ${error.message}`);
    }
  };
  const deleteCrate = async (id) => {
    await supabase.from("event_crates").delete().eq("id", id);
    loadAllData();
  };
  const deleteLocation = async (id) => {
    await supabase.from("event_locations").delete().eq("id", id);
    if (selectedLocId === id) setSelectedLocId(null);
    loadAllData();
  };
  // --- STOCK DISPONIBLE + GLISSER-DÉPOSER VERS LES CAISSES ---
  const [stockQuery, setStockQuery] = useState("");
  const [stockCategory, setStockCategory] = useState("");
  const [hideUnavailable, setHideUnavailable] = useState(false);
  // Objet en cours de déplacement (glisser, ou sélection au toucher)
  // { kind: "stock", objectId } | { kind: "item", itemId }
  const [picked, setPicked] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [dropping, setDropping] = useState(false);

  const catsOfObject = (o) => {
    const raw = o?.category;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "string" && raw.startsWith("[")) {
      try {
        const v = JSON.parse(raw);
        return Array.isArray(v) ? v : [v];
      } catch (e) {
        return [raw];
      }
    }
    return [raw];
  };

  const stockCategories = useMemo(
    () =>
      [
        ...new Set(objects.flatMap((o) => catsOfObject(o)).filter(Boolean)),
      ].sort((a, b) => String(a).localeCompare(String(b))),
    [objects],
  );

  // Objets de l'événement pas encore rangés dans une caisse
  const unplacedItems = useMemo(
    () => eventItems.filter((i) => !i.crate_id),
    [eventItems],
  );

  // Tout le stock, moins les objets déjà dans l'événement
  const availableStock = useMemo(() => {
    const inEvent = new Set(eventItems.map((i) => Number(i.object_id)));
    const q = stockQuery.trim().toLowerCase();
    return objects
      .filter((o) => !inEvent.has(Number(o.id)))
      .filter(
        (o) =>
          !q ||
          (o.name || "").toLowerCase().includes(q) ||
          String(o.crate ?? "") === q.replace(/^caisse\s*/, ""),
      )
      .filter((o) => !stockCategory || catsOfObject(o).includes(stockCategory))
      .filter((o) => !hideUnavailable || !unavailableObjects[o.id])
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [
    objects,
    eventItems,
    stockQuery,
    stockCategory,
    hideUnavailable,
    unavailableObjects,
  ]);

  // Nombre d'objets indispo parmi ceux qui ne sont pas déjà dans l'événement
  const unavailableCount = useMemo(() => {
    const inEvent = new Set(eventItems.map((i) => Number(i.object_id)));
    return objects.filter(
      (o) => !inEvent.has(Number(o.id)) && unavailableObjects[o.id],
    ).length;
  }, [objects, eventItems, unavailableObjects]);

  const dropOnCrate = async (crateId, payload = picked) => {
    if (!payload || isEventValidated || dropping) return;
    setDropping(true);
    try {
      if (payload.kind === "item") {
        const { error } = await supabase
          .from("event_objects")
          .update({ crate_id: crateId })
          .eq("id", payload.itemId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("event_objects").insert([
          {
            event_id: selectedEvent.id,
            object_id: payload.objectId,
            crate_id: crateId,
            is_prepared: false,
          },
        ]);
        if (error) throw error;
      }
      setPicked(null);
      await loadAllData();
    } catch (err) {
      alert(`Impossible de placer l'objet : ${err.message}`);
    } finally {
      setDropping(false);
      setDropTarget(null);
    }
  };

  // Caisse « VRAC » du lieu sélectionné (créée au premier dépôt)
  const dropInVrac = async (payload = picked) => {
    if (!payload || isEventValidated) return;
    if (!selectedLocId) return alert("Sélectionnez d'abord un lieu.");
    let vrac = crates.find(
      (c) =>
        c.location_id === selectedLocId &&
        (c.crate_label || "").toUpperCase() === "VRAC",
    );
    if (!vrac) {
      const { data, error } = await supabase
        .from("event_crates")
        .insert([
          {
            event_id: selectedEvent.id,
            location_id: selectedLocId,
            crate_label: "VRAC",
            original_crate_id: null,
          },
        ])
        .select()
        .single();
      if (error) return alert(`Impossible de créer le vrac : ${error.message}`);
      vrac = data;
    }
    await dropOnCrate(vrac.id, payload);
  };

  // Nouvelle caisse pour l'événement, puis dépôt de l'objet dedans
  const dropInNewCrate = async (payload = picked) => {
    if (!payload || isEventValidated) return;
    if (!selectedLocId) return alert("Sélectionnez d'abord un lieu.");
    const usedNumbers = new Set(
      allGlobalCrates
        .map((c) => Number(c.crate_number))
        .concat(objects.map((o) => Number(o.crate) || 0)),
    );
    let suggestion = 1;
    while (usedNumbers.has(suggestion)) suggestion++;
    const answer = window.prompt(
      `Numéro de la nouvelle caisse (première caisse libre : ${suggestion}) :`,
      String(suggestion),
    );
    if (answer === null) {
      setDropTarget(null);
      return;
    }
    const n = parseInt(answer, 10);
    if (Number.isNaN(n) || n <= 0) return alert("Numéro de caisse invalide.");

    // Déjà dans l'événement : on dépose simplement dedans
    let globalCrate = allGlobalCrates.find((c) => Number(c.crate_number) === n);
    const existing = crates.find(
      (c) =>
        (globalCrate && c.original_crate_id === globalCrate.id) ||
        (c.crate_label || "").toLowerCase() === `caisse ${n}`,
    );
    if (existing) return dropOnCrate(existing.id, payload);

    if (
      (globalCrate && occupiedCrateIdsAtDates.includes(globalCrate.id)) ||
      occupiedCrateNumbers.includes(n)
    )
      return alert(
        `La caisse ${n} est déjà utilisée par un autre événement aux mêmes dates.`,
      );
    const content = objects.filter((o) => Number(o.crate) === n).length;
    if (
      content > 0 &&
      !window.confirm(
        `La caisse ${n} contient déjà ${content} objet(s) dans le stock. Ils apparaîtront comme « à sortir » dans le scénario. Continuer ?`,
      )
    )
      return;

    try {
      if (!globalCrate) {
        const { data, error } = await supabase
          .from("crates")
          .upsert({ crate_number: n }, { onConflict: "crate_number" })
          .select()
          .single();
        if (error) throw error;
        globalCrate = data;
      }
      const { data: newCrate, error } = await supabase
        .from("event_crates")
        .insert([
          {
            event_id: selectedEvent.id,
            location_id: selectedLocId,
            crate_label: `Caisse ${n}`,
            original_crate_id: globalCrate.id,
          },
        ])
        .select()
        .single();
      if (error) throw error;
      await dropOnCrate(newCrate.id, payload);
    } catch (err) {
      alert(`Impossible de créer la caisse : ${err.message}`);
    }
  };

  // Zone de dépôt (glisser ou toucher) réutilisable
  const dropZoneProps = (key, onDropPayload) => ({
    onDragOver: (e) => {
      if (isEventValidated) return;
      e.preventDefault();
      if (dropTarget !== key) setDropTarget(key);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setDropTarget(null);
    },
    onDrop: (e) => {
      e.preventDefault();
      let payload = picked;
      try {
        payload = JSON.parse(e.dataTransfer.getData("text/plain"));
      } catch (err) {
        /* sélection courante */
      }
      onDropPayload(payload);
    },
    onClick: () => picked && onDropPayload(picked),
  });

  // Retire l'objet de l'événement (sans toucher à sa caisse réelle)
  const unassignItem = async (item) => {
    if (isEventValidated) return;
    const { error } = await supabase
      .from("event_objects")
      .delete()
      .eq("id", item.id);
    if (error) alert(`Impossible de retirer l'objet : ${error.message}`);
    loadAllData();
  };

  const dragProps = (payload) =>
    isEventValidated
      ? {}
      : {
          draggable: true,
          onDragStart: (e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", JSON.stringify(payload));
            setPicked(payload);
          },
          onDragEnd: () => setDropTarget(null),
        };

  const isPicked = (payload) =>
    picked &&
    picked.kind === payload.kind &&
    (payload.kind === "item"
      ? picked.itemId === payload.itemId
      : picked.objectId === payload.objectId);

  const togglePick = (payload) => setPicked(isPicked(payload) ? null : payload);

  const pickedLabel = (() => {
    if (!picked) return "";
    if (picked.kind === "item")
      return (
        eventItems.find((i) => i.id === picked.itemId)?.objects?.name || ""
      );
    return objects.find((o) => o.id === picked.objectId)?.name || "";
  })();

  const addObject = async (id) => {
    await supabase
      .from("event_objects")
      .insert([{ event_id: selectedEvent.id, object_id: id }]);
    loadAllData();
  };

  return (
    <div className="max-w-[1600px] mx-auto p-4 md:p-8 space-y-8 bg-slate-50 min-h-screen text-left relative">
      {/* MODAL LIEU */}
      {isLocModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[10001] flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] p-8 w-full max-w-md shadow-2xl">
            <h2 className="text-xl font-black uppercase italic mb-6 text-slate-900 text-left">
              Nouveau Lieu
            </h2>
            <input
              autoFocus
              className="w-full bg-slate-50 border-2 rounded-2xl px-5 py-4 font-bold mb-4 outline-none focus:border-indigo-500"
              value={newLocationName}
              onChange={(e) => setNewLocationName(e.target.value)}
            />
            <button
              onClick={handleCreateAndAddLocation}
              className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase text-xs"
            >
              Créer et ajouter
            </button>
            <button
              onClick={() => setIsLocModalOpen(false)}
              className="w-full mt-2 text-slate-400 font-bold uppercase text-[10px]"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* MODAL CAISSE */}
      {isCrateModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[10001] flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] p-6 sm:p-8 w-full max-w-5xl shadow-2xl flex flex-col max-h-[90vh] min-h-0">
            <div className="flex justify-between items-center gap-3 mb-6 shrink-0">
              <h2 className="text-xl font-black uppercase italic text-slate-900">
                {pendingCrate
                  ? `Importation : Caisse #${pendingCrate.crate_number}`
                  : "Choisir une caisse disponible"}
              </h2>
              <X
                className="cursor-pointer text-slate-400"
                onClick={() => {
                  setIsCrateModalOpen(false);
                  setPendingCrate(null);
                }}
              />
            </div>
            {!pendingCrate ? (
              <>
                <div className="relative mb-6">
                  <input
                    className="w-full pl-12 pr-4 py-4 bg-slate-50 border-none rounded-2xl text-xs font-bold outline-none ring-2 ring-slate-100 focus:ring-indigo-500"
                    placeholder="Numéro de caisse..."
                    value={searchInCrateModal}
                    onChange={(e) => setSearchInCrateModal(e.target.value)}
                  />
                  <Search
                    size={20}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 overflow-y-auto min-h-0 flex-1 pr-2">
                  {filteredModalCrates.map((gc) => {
                    const stockItems = objects.filter(
                      (o) => o.crate === gc.crate_number,
                    );
                    const availableItems = stockItems.filter(
                      (o) =>
                        !eventItems.some((ei) => ei.object_id === o.id) &&
                        !unavailableObjects[o.id],
                    );
                    const busy = gc.occupiedBy;
                    return (
                      <div
                        key={gc.id}
                        onClick={() => !busy && startAssignCrate(gc)}
                        title={
                          busy
                            ? `Caisse déjà prise par « ${busy} » aux mêmes dates`
                            : undefined
                        }
                        className={`p-5 border-2 rounded-[2rem] transition-all flex flex-col group text-left ${
                          busy
                            ? "bg-slate-50 border-slate-100 opacity-50 grayscale cursor-not-allowed"
                            : "bg-white border-slate-100 cursor-pointer hover:border-indigo-600"
                        }`}
                      >
                        <div className="flex justify-between items-start gap-2 mb-2">
                          <span
                            className={`font-black text-sm uppercase ${
                              busy ? "" : "group-hover:text-indigo-600"
                            }`}
                          >
                            Caisse #{gc.crate_number ?? 0}
                          </span>
                          {busy ? (
                            <span className="text-[9px] font-black bg-slate-200 text-slate-600 px-2 py-0.5 rounded-lg text-right">
                              Prise : {busy}
                            </span>
                          ) : (
                            <span className="text-[9px] font-black bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-lg">
                              {availableItems.length} dispo
                            </span>
                          )}
                        </div>
                        <div className="mt-2 space-y-1 border-t pt-3 border-slate-50">
                          {stockItems.slice(0, 5).map((item) => (
                            <div
                              key={item.id}
                              className="text-[9px] font-bold text-slate-500 flex items-center gap-1.5 min-w-0"
                            >
                              <div
                                className={`w-1 h-1 rounded-full shrink-0 ${
                                  eventItems.some(
                                    (ei) => ei.object_id === item.id,
                                  )
                                    ? "bg-slate-200"
                                    : "bg-indigo-300"
                                }`}
                              />
                              <span className="truncate">{item.name}</span>
                              {unavailableObjects[item.id] && (
                                <span
                                  className="shrink-0 px-1.5 py-0.5 rounded bg-red-600 text-white text-[8px] font-black uppercase"
                                  title={unavailableObjects[item.id]}
                                >
                                  Indispo
                                </span>
                              )}
                            </div>
                          ))}
                          {stockItems.length > 5 && (
                            <p className="text-[8px] text-slate-300 pl-2">
                              +{stockItems.length - 5} autres...
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex flex-col flex-1 min-h-0 text-left">
                {(() => {
                  const importable = objects.filter(
                    (o) =>
                      o.crate === pendingCrate.crate_number &&
                      !eventItems.some((ei) => ei.object_id === o.id),
                  );
                  const allOn =
                    importable.length > 0 &&
                    importable.every((o) => selectedObjectIds.includes(o.id));
                  return (
                    <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPendingCrate(null);
                          setSelectedObjectIds([]);
                        }}
                        className="text-[10px] font-black uppercase text-indigo-600 flex items-center gap-1"
                      >
                        <ArrowRight size={12} className="rotate-180" /> Autre
                        caisse
                      </button>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-bold text-slate-400">
                          {selectedObjectIds.length}/{importable.length}{" "}
                          sélectionné(s)
                        </span>
                        {importable.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedObjectIds(
                                allOn ? [] : importable.map((o) => o.id),
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-100 text-[10px] font-black uppercase text-slate-600"
                          >
                            {allOn ? "Tout décocher" : "Tout cocher"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
                <div className="flex-1 min-h-0 overflow-y-auto space-y-2 mb-4 pr-2">
                  {objects
                    .filter(
                      (o) =>
                        o.crate === pendingCrate.crate_number &&
                        !eventItems.some((ei) => ei.object_id === o.id),
                    )
                    .map((obj) => (
                      <div
                        key={obj.id}
                        onClick={() =>
                          setSelectedObjectIds((prev) =>
                            prev.includes(obj.id)
                              ? prev.filter((i) => i !== obj.id)
                              : [...prev, obj.id],
                          )
                        }
                        className={`flex items-center justify-between p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                          selectedObjectIds.includes(obj.id)
                            ? "border-indigo-600 bg-indigo-50"
                            : "border-slate-100"
                        }`}
                      >
                        <span className="font-bold text-xs flex items-center gap-2 min-w-0">
                          <span className="truncate">{obj.name}</span>
                          {unavailableObjects[obj.id] && (
                            <span className="shrink-0 px-2 py-0.5 rounded-md bg-red-600 text-white text-[9px] font-black uppercase">
                              Indispo · {unavailableObjects[obj.id]}
                            </span>
                          )}
                        </span>
                        {selectedObjectIds.includes(obj.id) && (
                          <Check
                            size={16}
                            className="text-indigo-600 shrink-0"
                          />
                        )}
                      </div>
                    ))}
                </div>
                <button
                  onClick={confirmAssignCrate}
                  className="shrink-0 w-full py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase text-xs shadow-lg"
                >
                  Importer la sélection ({selectedObjectIds.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-start gap-4 border-b pb-6">
        <div className="text-left min-w-0">
          <button
            onClick={onBack}
            className="text-[10px] font-black uppercase text-indigo-600 mb-2 flex items-center gap-1 hover:translate-x-[-4px] transition-all"
          >
            <ArrowRight size={12} className="rotate-180" /> Retour
          </button>
          <div className="flex flex-wrap items-center gap-4 mb-4">
            <h1 className="text-3xl sm:text-4xl font-black uppercase italic text-slate-900 tracking-tighter break-words">
              {selectedEvent.name}
            </h1>
            {isEventValidated && (
              <div className="px-4 py-1.5 bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-full flex items-center gap-2 font-black text-[10px] uppercase shadow-sm">
                <Lock size={14} /> Logistique Validée
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2 sm:gap-4">
            <div className="flex items-center gap-2 px-3 py-1 bg-white border rounded-xl">
              <Calendar size={14} className="text-slate-400" />
              <span className="text-[10px] font-black uppercase text-slate-600">
                {selectedEvent.start_date
                  ? `Du ${new Date(selectedEvent.start_date).toLocaleDateString("fr-FR")}`
                  : "Dates non définies"}
                {selectedEvent.end_date &&
                selectedEvent.end_date !== selectedEvent.start_date
                  ? ` au ${new Date(selectedEvent.end_date).toLocaleDateString("fr-FR")}`
                  : ""}
              </span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1 bg-white border rounded-xl">
              <Layout size={14} className="text-slate-400" />
              <span className="text-[10px] font-black uppercase text-slate-600">
                Mode : {selectedEvent.display_mode}
              </span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex gap-1 bg-white p-1.5 rounded-2xl border shadow-sm shrink-0">
          <button
            onClick={() => setActiveTab("visualisation")}
            className={`px-3 sm:px-6 py-2.5 rounded-xl font-black text-[10px] uppercase flex items-center justify-center gap-2 transition-all ${
              activeTab === "visualisation"
                ? "bg-indigo-600 text-white shadow-lg"
                : "text-slate-400"
            }`}
          >
            <Eye size={14} /> Visualisation
          </button>
          <button
            onClick={() => setActiveTab("config")}
            className={`px-3 sm:px-6 py-2.5 rounded-xl font-black text-[10px] uppercase flex items-center justify-center gap-2 transition-all ${
              activeTab === "config"
                ? "bg-slate-900 text-white"
                : "text-slate-400"
            }`}
          >
            <Settings size={14} /> Config
          </button>
          <button
            onClick={() => setActiveTab("responsables")}
            className={`relative px-3 sm:px-6 py-2.5 rounded-xl font-black text-[10px] uppercase flex items-center justify-center gap-2 transition-all ${
              activeTab === "responsables"
                ? "bg-indigo-600 text-white shadow-lg"
                : "text-slate-400"
            }`}
          >
            <Users size={14} /> Responsables
            {locationsWithoutReferent.length > 0 && (
              <span
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center ring-2 ring-white"
                title={`${locationsWithoutReferent.length} lieu(x) sans responsable`}
              >
                !
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("scenario")}
            className={`px-3 sm:px-6 py-2.5 rounded-xl font-black text-[10px] uppercase flex items-center justify-center gap-2 transition-all ${
              activeTab === "scenario"
                ? "bg-emerald-600 text-white shadow-lg"
                : "text-slate-400"
            }`}
          >
            <ClipboardList size={14} /> Scénario
          </button>
        </div>
      </div>

      {/* VUE 1 : VISUALISATION */}
      {activeTab === "visualisation" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={vizQuery}
                onChange={(e) => setVizQuery(e.target.value)}
                placeholder="Trouver un objet (plusieurs : séparer par des virgules)..."
                className="w-full pl-11 pr-10 py-3 bg-white border rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {vizQuery && (
                <button
                  type="button"
                  onClick={() => setVizQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-300 hover:text-slate-500"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            {vizTerms.length > 0 ? (
              <span
                className={`text-[11px] font-black uppercase shrink-0 ${
                  vizMatchCount > 0 ? "text-indigo-600" : "text-red-500"
                }`}
              >
                {vizMatchCount > 0
                  ? `${vizMatchCount} objet(s) trouvé(s)`
                  : "Aucun objet trouvé"}
              </span>
            ) : (
              <CollapseAllButton />
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-left animate-in fade-in duration-500">
            {locations.map((loc) => {
              const locCrates = crates.filter((c) => c.location_id === loc.id);
              const locHasMatch =
                vizTerms.length === 0 ||
                locCrates.some((c) => crateHasVizMatch(c.id));
              return (
                <div
                  key={loc.id}
                  className={`bg-white rounded-[2.5rem] p-8 border shadow-sm transition-opacity ${
                    locHasMatch ? "" : "opacity-40"
                  }`}
                >
                  <h3 className="font-black text-lg uppercase italic text-slate-800 mb-6 flex items-center gap-2">
                    <MapPin size={20} className="text-indigo-600" />{" "}
                    {loc.event_specific_name}
                  </h3>
                  <div className="space-y-4">
                    {locCrates.map((crate) => (
                      <div
                        key={crate.id}
                        className={`p-4 rounded-3xl border text-left ${
                          vizTerms.length > 0 && crateHasVizMatch(crate.id)
                            ? "bg-yellow-50 border-yellow-300"
                            : "bg-slate-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleCrate(crate.id)}
                          className="w-full font-black text-xs uppercase italic text-slate-700 flex items-center gap-2 text-left"
                        >
                          <Box size={14} className="text-amber-500 shrink-0" />
                          <span className="flex-1 min-w-0 truncate">
                            {crate.crate_label}
                          </span>
                          <span className="text-[10px] not-italic font-bold text-slate-400 shrink-0">
                            {
                              eventItems.filter((i) => i.crate_id === crate.id)
                                .length
                            }{" "}
                            obj.
                          </span>
                          {collapsedCrates[crate.id] ? (
                            <ChevronDown
                              size={14}
                              className="text-slate-300 shrink-0"
                            />
                          ) : (
                            <ChevronUp
                              size={14}
                              className="text-slate-300 shrink-0"
                            />
                          )}
                        </button>
                        {!collapsedCrates[crate.id] && (
                          <div className="space-y-1 pl-6 border-l-2 mt-2">
                            {eventItems
                              .filter((i) => i.crate_id === crate.id)
                              .map((item) => (
                                <div
                                  key={item.id}
                                  className={`text-[11px] font-bold ${
                                    itemMatchesViz(item)
                                      ? "text-slate-900"
                                      : "text-slate-500"
                                  }`}
                                >
                                  •{" "}
                                  {itemMatchesViz(item) ? (
                                    <mark className="bg-yellow-300 rounded px-1">
                                      {item.objects?.name}
                                    </mark>
                                  ) : (
                                    item.objects?.name
                                  )}
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VUE 2 : CONFIGURATION */}
      {activeTab === "config" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-left h-[600px] animate-in fade-in duration-300">
          <div className="bg-white p-6 rounded-[2.5rem] border shadow-sm flex flex-col">
            <div className="flex justify-between items-center mb-6 text-left">
              <h3 className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-2">
                <MapPin size={14} /> 1. Lieux
              </h3>
              {!isEventValidated && (
                <Plus
                  className="cursor-pointer text-indigo-600"
                  onClick={() => setIsLocModalOpen(true)}
                />
              )}
            </div>
            {!isEventValidated && (
              <select
                className="w-full p-4 bg-slate-50 border-none rounded-2xl text-xs font-black uppercase outline-none mb-4 cursor-pointer"
                onChange={async (e) => {
                  const l = allGlobalLieux.find(
                    (gl) => gl.id === e.target.value,
                  );
                  if (l) {
                    await supabase.from("event_locations").insert([
                      {
                        event_id: selectedEvent.id,
                        event_specific_name: l.name,
                        location_id: l.id,
                      },
                    ]);
                    loadAllData();
                  }
                }}
                value=""
              >
                <option value="">+ STOCK GLOBAL</option>
                {availableGlobalLieux.map((gl) => (
                  <option key={gl.id} value={gl.id}>
                    {gl.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex-1 overflow-y-auto space-y-2">
              {locations.map((loc) => (
                <div
                  key={loc.id}
                  onClick={() => setSelectedLocId(loc.id)}
                  className={`flex items-center justify-between p-4 rounded-2xl border-2 cursor-pointer ${
                    selectedLocId === loc.id
                      ? "border-indigo-600 bg-indigo-50/30"
                      : "bg-slate-50"
                  }`}
                >
                  <span className="font-black text-xs uppercase">
                    {loc.event_specific_name}
                  </span>
                  {!isEventValidated && (
                    <Trash2
                      size={14}
                      className="text-slate-300 hover:text-red-500 cursor-pointer"
                      onClick={() => deleteLocation(loc.id)}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white p-6 rounded-[2.5rem] border shadow-sm flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-2">
                <Box size={14} /> 2. Caisses
              </h3>
              <CollapseAllButton />
            </div>
            {!isEventValidated && (
              <button
                onClick={() => setIsCrateModalOpen(true)}
                className="w-full p-4 mb-4 bg-amber-50 text-amber-700 border-2 border-dashed border-amber-200 rounded-2xl font-black text-[10px] uppercase hover:bg-amber-100 transition-all"
              >
                <Plus size={16} /> Affecter du stock
              </button>
            )}
            {picked && !isEventValidated && (
              <div className="mb-4 p-3 rounded-2xl bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  « {pickedLabel} » : touchez une caisse pour l'y déposer
                </span>
                <button
                  type="button"
                  onClick={() => setPicked(null)}
                  className="shrink-0 p-1 rounded-lg hover:bg-white/20"
                >
                  <X size={14} />
                </button>
              </div>
            )}
            <div className="flex-1 overflow-y-auto space-y-4">
              {filteredCrates.length === 0 && (
                <p className="text-xs text-slate-400 italic px-1">
                  Aucune caisse pour ce lieu : utilisez « Affecter du stock ».
                </p>
              )}
              {filteredCrates.map((crate) => {
                const itemsInCrate = eventItems.filter(
                  (i) => i.crate_id === crate.id,
                );
                const isTarget = dropTarget === crate.id;
                return (
                  <div
                    key={crate.id}
                    onDragOver={(e) => {
                      if (isEventValidated) return;
                      e.preventDefault();
                      if (dropTarget !== crate.id) setDropTarget(crate.id);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget))
                        setDropTarget(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      let payload = picked;
                      try {
                        payload = JSON.parse(
                          e.dataTransfer.getData("text/plain"),
                        );
                      } catch (err) {
                        /* on garde la sélection courante */
                      }
                      dropOnCrate(crate.id, payload);
                    }}
                    className={`bg-white rounded-3xl border shadow-sm overflow-hidden transition-all ${
                      isTarget
                        ? "border-indigo-500 ring-4 ring-indigo-100 scale-[1.01]"
                        : picked && !isEventValidated
                          ? "border-dashed border-indigo-300"
                          : "hover:border-amber-400"
                    }`}
                  >
                    <div className="p-4 bg-slate-50 border-b flex justify-between items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          picked && !isEventValidated
                            ? dropOnCrate(crate.id)
                            : toggleCrate(crate.id)
                        }
                        className="flex-1 min-w-0 flex items-center gap-2 text-left"
                      >
                        <span className="font-black text-xs uppercase italic text-slate-800 truncate">
                          {crate.crate_label}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 shrink-0">
                          {itemsInCrate.length} obj.
                        </span>
                        {itemsInCrate.some(
                          (i) => unavailableObjects[i.object_id],
                        ) && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-red-600 text-white text-[8px] font-black uppercase">
                            {
                              itemsInCrate.filter(
                                (i) => unavailableObjects[i.object_id],
                              ).length
                            }{" "}
                            indispo
                          </span>
                        )}
                        {picked && !isEventValidated ? (
                          <span className="text-[9px] font-black uppercase text-indigo-600 shrink-0">
                            Déposer ici
                          </span>
                        ) : collapsedCrates[crate.id] ? (
                          <ChevronDown
                            size={14}
                            className="text-slate-300 shrink-0"
                          />
                        ) : (
                          <ChevronUp
                            size={14}
                            className="text-slate-300 shrink-0"
                          />
                        )}
                      </button>
                      {!isEventValidated && (
                        <Trash2
                          size={14}
                          className="text-slate-300 hover:text-red-500 cursor-pointer shrink-0"
                          onClick={() => deleteCrate(crate.id)}
                        />
                      )}
                    </div>
                    {!collapsedCrates[crate.id] && (
                      <div className="p-2 space-y-1 text-left">
                        {itemsInCrate.length === 0 && (
                          <p className="px-2 py-1 text-[10px] text-slate-300 italic">
                            Glissez des objets ici
                          </p>
                        )}
                        {itemsInCrate.map((item) => {
                          const payload = { kind: "item", itemId: item.id };
                          return (
                            <div
                              key={item.id}
                              {...dragProps(payload)}
                              className={`px-2 py-1.5 rounded-lg text-[10px] font-bold flex items-center gap-1.5 ${
                                isPicked(payload)
                                  ? "bg-indigo-50 text-indigo-700"
                                  : "text-slate-500 hover:bg-slate-50"
                              } ${isEventValidated ? "" : "cursor-grab active:cursor-grabbing"}`}
                            >
                              <button
                                type="button"
                                disabled={isEventValidated}
                                onClick={() => togglePick(payload)}
                                className="flex-1 min-w-0 truncate text-left"
                                title="Déplacer vers une autre caisse"
                              >
                                • {item.objects?.name}
                              </button>
                              {unavailableObjects[item.object_id] && (
                                <span
                                  className="shrink-0 px-1.5 py-0.5 rounded bg-red-600 text-white text-[8px] font-black uppercase"
                                  title={`Aussi pris : ${unavailableObjects[item.object_id]}`}
                                >
                                  Indispo
                                </span>
                              )}
                              {!isEventValidated && (
                                <button
                                  type="button"
                                  onClick={() => unassignItem(item)}
                                  className="shrink-0 p-0.5 text-slate-300 hover:text-red-500"
                                  title="Retirer de l'événement"
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* ZONES DE DÉPÔT : vrac et nouvelle caisse */}
              {!isEventValidated && (
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      key: "__vrac",
                      label: "Vrac",
                      hint: "sans caisse",
                      action: dropInVrac,
                    },
                    {
                      key: "__new",
                      label: "+ Nouvelle caisse",
                      hint: "numéro demandé",
                      action: dropInNewCrate,
                    },
                  ].map((z) => (
                    <div
                      key={z.key}
                      {...dropZoneProps(z.key, z.action)}
                      className={`p-4 rounded-3xl border-2 border-dashed text-center transition-all ${
                        dropTarget === z.key
                          ? "border-indigo-500 bg-indigo-50 ring-4 ring-indigo-100"
                          : picked
                            ? "border-indigo-300 bg-indigo-50/40 cursor-pointer"
                            : "border-slate-200"
                      }`}
                    >
                      <p className="font-black text-[11px] uppercase text-slate-600">
                        {z.label}
                      </p>
                      <p className="text-[9px] font-bold text-slate-400">
                        {picked ? "Déposer ici" : z.hint}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white p-6 rounded-[2.5rem] border shadow-sm flex flex-col lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[32rem]">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-2">
                <Package size={14} /> 3. Stock disponible
                <span className="font-bold normal-case">
                  ({availableStock.length})
                </span>
              </h3>
            </div>

            {isEventValidated ? (
              <p className="text-xs text-slate-400 italic">
                Logistique validée : le contenu de l'événement est verrouillé.
              </p>
            ) : (
              <>
                <div className="space-y-2 mb-4">
                  <div className="relative">
                    <Search
                      size={12}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      className="w-full pl-8 pr-8 py-2.5 bg-slate-50 rounded-xl text-[11px] font-bold outline-none focus:ring-2 focus:ring-indigo-200"
                      placeholder="Nom d'objet ou n° de caisse..."
                      value={stockQuery}
                      onChange={(e) => setStockQuery(e.target.value)}
                    />
                    {stockQuery && (
                      <button
                        type="button"
                        onClick={() => setStockQuery("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-500"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  {stockCategories.length > 0 && (
                    <select
                      value={stockCategory}
                      onChange={(e) => setStockCategory(e.target.value)}
                      className="w-full bg-slate-50 text-[10px] font-black uppercase p-2.5 rounded-xl outline-none text-slate-500"
                    >
                      <option value="">Toutes les catégories</option>
                      {stockCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                  {unavailableCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setHideUnavailable((v) => !v)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all ${
                        hideUnavailable
                          ? "bg-red-600 text-white"
                          : "bg-red-50 text-red-600 hover:bg-red-100"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {hideUnavailable ? (
                          <EyeOff size={14} />
                        ) : (
                          <Eye size={14} />
                        )}
                        {hideUnavailable
                          ? "Indispo masqués"
                          : "Masquer les indispo"}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-white/20">
                        {unavailableCount}
                      </span>
                    </button>
                  )}
                  <p className="text-[10px] text-slate-400">
                    Glissez un objet sur une caisse, ou touchez-le puis touchez
                    la caisse.
                  </p>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto space-y-2 max-h-[70vh] lg:max-h-none pr-1">
                  {unplacedItems.length > 0 && (
                    <div className="mb-3 p-2 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
                      <p className="px-1 text-[9px] font-black uppercase text-amber-600">
                        Dans l'événement, sans caisse ({unplacedItems.length})
                      </p>
                      {unplacedItems.map((item) => {
                        const payload = { kind: "item", itemId: item.id };
                        return (
                          <div
                            key={item.id}
                            {...dragProps(payload)}
                            className={`flex items-center gap-2 p-2 rounded-xl cursor-grab active:cursor-grabbing ${
                              isPicked(payload)
                                ? "bg-indigo-600 text-white"
                                : "bg-white text-slate-700"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => togglePick(payload)}
                              className="flex-1 min-w-0 text-left text-[11px] font-bold truncate"
                            >
                              {item.objects?.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => unassignItem(item)}
                              className="shrink-0 p-0.5 opacity-50 hover:opacity-100"
                              title="Retirer de l'événement"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {availableStock.length === 0 && (
                    <p className="text-xs text-slate-400 italic px-1">
                      Aucun objet ne correspond.
                    </p>
                  )}
                  {availableStock.slice(0, 200).map((obj) => {
                    const payload = { kind: "stock", objectId: obj.id };
                    const on = isPicked(payload);
                    return (
                      <div
                        key={obj.id}
                        {...dragProps(payload)}
                        onClick={() => togglePick(payload)}
                        className={`flex items-center gap-2 p-3 border rounded-2xl cursor-grab active:cursor-grabbing select-none transition-all ${
                          on
                            ? "bg-indigo-600 border-indigo-600 text-white"
                            : "bg-white hover:border-indigo-300"
                        }`}
                      >
                        <GripVertical
                          size={14}
                          className={on ? "text-white/60" : "text-slate-300"}
                        />
                        <div className="flex-1 min-w-0">
                          <p
                            className={`font-bold text-[11px] truncate ${
                              on ? "text-white" : "text-slate-700"
                            }`}
                          >
                            {obj.name}
                          </p>
                          <p
                            className={`text-[9px] font-black uppercase ${
                              on ? "text-white/70" : "text-slate-400"
                            }`}
                          >
                            {Number(obj.crate) > 0
                              ? `Caisse ${obj.crate}`
                              : "Vrac"}
                            {Number(obj.quantity) > 1
                              ? ` · ×${obj.quantity}`
                              : ""}
                          </p>
                        </div>
                        {unavailableObjects[obj.id] && (
                          <span
                            className="shrink-0 px-2 py-0.5 rounded-md bg-red-600 text-white text-[9px] font-black uppercase"
                            title={unavailableObjects[obj.id]}
                          >
                            Indispo
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {availableStock.length > 200 && (
                    <p className="text-[10px] text-slate-400 text-center py-2">
                      {availableStock.length - 200} objet(s) de plus : affinez
                      la recherche.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* VUE 3 : SCÉNARIO (par caisse) */}
      {activeTab === "scenario" &&
        (() => {
          const toPrepare = eventItems.filter(
            (i) => i.crate_id && !i.is_prepared,
          ).length;
          const inPlace = eventItems.filter((i) => i.is_prepared).length;
          const orderedCrates = [...crates].sort((a, b) => {
            const la = locations.findIndex((l) => l.id === a.location_id);
            const lb = locations.findIndex((l) => l.id === b.location_id);
            return la !== lb
              ? la - lb
              : eventCrateNumber(a) - eventCrateNumber(b);
          });
          const unassigned = eventItems.filter((i) => !i.crate_id);
          const outsideNum = parseInt(outsideCrate, 10);
          const outsideObjects = Number.isNaN(outsideNum)
            ? []
            : objects.filter((o) => (Number(o.crate) || 0) === outsideNum);

          const SortirButton = ({ onClick, busy }) => (
            <button
              type="button"
              onClick={onClick}
              disabled={busy}
              className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 text-[9px] font-black uppercase hover:bg-rose-600 hover:text-white transition-all disabled:opacity-40"
              title="Sortir l'objet vers une autre caisse"
            >
              {busy ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <LogOut size={12} />
              )}
              Sortir
            </button>
          );

          return (
            <div className="space-y-6 animate-in fade-in duration-500 text-left">
              {!isEventValidated && locationsWithoutReferent.length > 0 && (
                <div className="p-5 rounded-[2rem] border-2 border-red-200 bg-red-50 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-3 flex-1">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-red-600 text-white font-black flex items-center justify-center">
                      !
                    </span>
                    <div>
                      <p className="font-black text-sm uppercase text-red-700">
                        Validation du stock impossible
                      </p>
                      <p className="text-[11px] font-bold text-red-500">
                        {locationsWithoutReferent.length} lieu(x) sans
                        responsable :{" "}
                        {locationsWithoutReferent
                          .map((l) => l.event_specific_name)
                          .join(", ")}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("responsables")}
                    className="shrink-0 px-4 py-3 rounded-xl bg-red-600 text-white text-[10px] font-black uppercase"
                  >
                    Affecter les responsables
                  </button>
                </div>
              )}
              {isEventValidated && (
                <button
                  type="button"
                  onClick={printEventSheets}
                  className="w-full p-5 rounded-[2rem] border-2 border-slate-900 bg-white text-slate-900 font-black uppercase flex items-center justify-between gap-4 hover:bg-slate-900 hover:text-white transition-all"
                >
                  <span className="flex items-center gap-4 text-left">
                    <Printer size={24} />
                    <span>
                      <span className="block text-sm">
                        Exporter pour impression
                      </span>
                      <span className="block text-[10px] opacity-60 normal-case font-bold">
                        Un lieu par page : caisses avec QR code, contenu et
                        responsables
                      </span>
                    </span>
                  </span>
                  <ChevronRight size={20} />
                </button>
              )}
              {isTransferReady && (
                <button
                  disabled={isTransferring}
                  onClick={confirmGlobalTransfer}
                  className="w-full p-6 rounded-[2rem] font-black uppercase italic shadow-xl transition-all flex items-center justify-between border-2 border-emerald-500 bg-emerald-50 text-emerald-900 active:scale-95"
                >
                  <div className="flex items-center gap-4 text-left">
                    {isTransferring ? (
                      <Loader2
                        size={24}
                        className="animate-spin text-emerald-600"
                      />
                    ) : (
                      <CheckCircle size={24} className="text-emerald-600" />
                    )}
                    <div>
                      <h3 className="font-black uppercase text-sm">
                        Valider et verrouiller le transfert global
                      </h3>
                      <p className="text-[10px] opacity-60">
                        Mise à jour définitive du stock réel
                      </p>
                    </div>
                  </div>
                  <ChevronRight size={20} />
                </button>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 text-[10px] font-black uppercase">
                  {toPrepare} à préparer
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-[10px] font-black uppercase">
                  {inPlace} en place
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-600 text-[10px] font-black uppercase">
                  {movements.outgoing.length} à sortir
                </span>
                <span className="flex-1" />
                <CollapseAllButton />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
                {orderedCrates.map((crate) => {
                  const items = eventItems.filter(
                    (i) => i.crate_id === crate.id,
                  );
                  const num = eventCrateNumber(crate);
                  const outs = movements.outgoing.filter(
                    (o) => Number(o.origin) === num && num > 0,
                  );
                  const done = items.filter((i) => i.is_prepared).length;
                  const complete =
                    items.length > 0 &&
                    done === items.length &&
                    outs.length === 0;
                  const loc = locations.find((l) => l.id === crate.location_id);
                  const open = !collapsedCrates[crate.id];
                  return (
                    <div
                      key={crate.id}
                      className={`bg-white rounded-[2rem] border-2 shadow-sm overflow-hidden ${
                        complete ? "border-emerald-200" : "border-slate-100"
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2 pr-3 ${
                          complete ? "bg-emerald-50" : "bg-slate-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleCrate(crate.id)}
                          className="flex-1 min-w-0 p-4 flex items-center gap-3 text-left"
                        >
                          <Box
                            size={18}
                            className={`shrink-0 ${
                              complete ? "text-emerald-600" : "text-amber-500"
                            }`}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-black text-sm uppercase italic text-slate-800 truncate">
                              {crate.crate_label}
                            </p>
                            <p className="text-[10px] font-bold uppercase text-slate-400 truncate">
                              {loc?.event_specific_name || "Sans lieu"} · {done}
                              /{items.length} en place
                              {outs.length > 0
                                ? ` · ${outs.length} à sortir`
                                : ""}
                            </p>
                          </div>
                          {open ? (
                            <ChevronUp
                              size={16}
                              className="text-slate-300 shrink-0"
                            />
                          ) : (
                            <ChevronDown
                              size={16}
                              className="text-slate-300 shrink-0"
                            />
                          )}
                        </button>
                        {!isEventValidated && items.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCratePrepared(items, done !== items.length)
                            }
                            className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[9px] font-black uppercase border-2 transition-all ${
                              done === items.length
                                ? "bg-emerald-500 border-emerald-500 text-white"
                                : "bg-white border-slate-200 text-slate-500 hover:border-emerald-400 hover:text-emerald-600"
                            }`}
                            title={
                              done === items.length
                                ? "Tout décocher dans cette caisse"
                                : "Tout cocher dans cette caisse"
                            }
                          >
                            <CheckCheck size={14} />
                            {done === items.length
                              ? "Tout décocher"
                              : "Tout cocher"}
                          </button>
                        )}
                      </div>

                      {open && (
                        <div className="p-3 space-y-1">
                          {items.length === 0 && outs.length === 0 && (
                            <p className="px-2 py-1 text-[11px] text-slate-400 italic">
                              Caisse vide.
                            </p>
                          )}
                          {items.map((item) => {
                            const origin = originOf(item);
                            const moves = origin !== null && origin !== num;
                            return (
                              <div
                                key={item.id}
                                className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-slate-50"
                              >
                                <button
                                  type="button"
                                  disabled={isEventValidated}
                                  onClick={() => togglePreparedIn(item)}
                                  className={`shrink-0 w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${
                                    item.is_prepared
                                      ? "bg-emerald-500 border-emerald-500 text-white"
                                      : "border-slate-200 text-transparent hover:border-emerald-400"
                                  }`}
                                  title={
                                    item.is_prepared
                                      ? "En place"
                                      : "Marquer en place"
                                  }
                                >
                                  <Check size={14} strokeWidth={3} />
                                </button>
                                <div className="flex-1 min-w-0">
                                  <p
                                    className={`text-[12px] font-bold truncate ${
                                      item.is_prepared
                                        ? "text-slate-400 line-through"
                                        : "text-slate-700"
                                    }`}
                                  >
                                    {item.objects?.name}
                                  </p>
                                  <p
                                    className={`text-[10px] font-black uppercase flex items-center gap-1 ${
                                      moves
                                        ? "text-indigo-600"
                                        : "text-slate-300"
                                    }`}
                                  >
                                    {origin === null ? (
                                      "Provenance inconnue"
                                    ) : moves ? (
                                      <>
                                        {isEventValidated
                                          ? "Venait de"
                                          : "À prendre dans"}{" "}
                                        <span className="px-1.5 py-0.5 rounded-md bg-indigo-50">
                                          {crateLabelOf(origin)}
                                        </span>
                                      </>
                                    ) : (
                                      "Déjà dans cette caisse"
                                    )}
                                  </p>
                                </div>
                                <SortirButton
                                  busy={movingId === item.object_id}
                                  onClick={() =>
                                    sortirObjet({
                                      objectId: item.object_id,
                                      name: item.objects?.name,
                                      fromCrate:
                                        Number(item.objects?.crate) || 0,
                                      eventItemId: item.id,
                                    })
                                  }
                                />
                              </div>
                            );
                          })}
                          {outs.length > 0 && (
                            <div className="mt-2 pt-2 border-t border-dashed border-rose-200 space-y-1">
                              <p className="px-2 text-[9px] font-black uppercase text-rose-400">
                                Dans la caisse mais pas dans l'événement
                              </p>
                              {outs.map((o) => (
                                <div
                                  key={o.id}
                                  className="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-rose-50/50"
                                >
                                  <p className="flex-1 min-w-0 text-[12px] font-bold text-rose-900 truncate">
                                    {o.name}
                                  </p>
                                  <SortirButton
                                    busy={movingId === o.id}
                                    onClick={() =>
                                      sortirObjet({
                                        objectId: o.id,
                                        name: o.name,
                                        fromCrate: num,
                                      })
                                    }
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {unassigned.length > 0 && (
                  <div className="bg-amber-50 rounded-[2rem] border-2 border-amber-200 p-4 space-y-1">
                    <p className="font-black text-sm uppercase italic text-amber-700 mb-2">
                      Sans caisse ({unassigned.length})
                    </p>
                    <p className="text-[10px] text-amber-600 mb-2">
                      À placer dans une caisse depuis l'onglet Config.
                    </p>
                    {unassigned.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-white"
                      >
                        <p className="flex-1 min-w-0 text-[12px] font-bold text-slate-700 truncate">
                          {item.objects?.name}
                        </p>
                        <SortirButton
                          busy={movingId === item.object_id}
                          onClick={() =>
                            sortirObjet({
                              objectId: item.object_id,
                              name: item.objects?.name,
                              fromCrate: Number(item.objects?.crate) || 0,
                              eventItemId: item.id,
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* SORTIE DEPUIS UNE CAISSE HORS ÉVÉNEMENT */}
              <div className="bg-white rounded-[2rem] border-2 border-dashed border-slate-200 p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <h3 className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-2 flex-1">
                    <LogOut size={14} /> Sortir un objet d'une autre caisse du
                    stock
                  </h3>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={outsideCrate}
                    onChange={(e) => setOutsideCrate(e.target.value)}
                    placeholder="N° de caisse (0 = vrac)"
                    className="sm:w-56 p-3 bg-slate-50 rounded-xl font-black text-sm outline-none focus:ring-2 focus:ring-rose-200"
                  />
                </div>
                {outsideCrate !== "" &&
                  (outsideObjects.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      Aucun objet dans {crateLabelOf(outsideNum)}.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                      {outsideObjects.map((o) => {
                        const ei = eventItems.find(
                          (i) => Number(i.object_id) === Number(o.id),
                        );
                        return (
                          <div
                            key={o.id}
                            className="flex items-center gap-2 p-2 rounded-xl bg-slate-50"
                          >
                            <div className="flex-1 min-w-0">
                              <p className="text-[12px] font-bold text-slate-700 truncate">
                                {o.name}
                              </p>
                              {ei && (
                                <p className="text-[9px] font-black uppercase text-indigo-500">
                                  dans l'événement
                                </p>
                              )}
                            </div>
                            <SortirButton
                              busy={movingId === o.id}
                              onClick={() =>
                                sortirObjet({
                                  objectId: o.id,
                                  name: o.name,
                                  fromCrate: outsideNum,
                                  eventItemId: ei?.id,
                                })
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </div>
            </div>
          );
        })()}

      {/* VUE : RESPONSABLES PAR LIEU */}
      {activeTab === "responsables" && (
        <div className="space-y-6 animate-in fade-in duration-500 text-left">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <p className="flex-1 text-[10px] font-black uppercase text-indigo-500 tracking-widest">
              Un ou plusieurs responsables par lieu (toutes ses caisses)
            </p>
            {locations.length > 0 && (
              <span
                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase ${
                  locationsWithoutReferent.length > 0
                    ? "bg-red-50 text-red-600"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {locations.length - locationsWithoutReferent.length}/
                {locations.length} lieu(x) couvert(s)
              </span>
            )}
          </div>

          {locations.length === 0 ? (
            <div className="bg-white rounded-[2rem] p-12 text-center border-2 border-dashed border-slate-100">
              <Users className="mx-auto text-slate-200 mb-3" size={40} />
              <p className="text-slate-400 font-bold text-sm">
                Aucun lieu configuré
              </p>
              <p className="text-xs text-slate-300 mt-1">
                Ajoutez des lieux dans l'onglet Config.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
              {locations.map((loc) => {
                const ids = staffIdsOf(loc);
                const assigned = ids
                  .map((id) => allStaff.find((s) => Number(s.id) === id))
                  .filter(Boolean);
                const available = allStaff.filter(
                  (s) => !ids.includes(Number(s.id)),
                );
                const locCrates = crates.filter(
                  (c) => c.location_id === loc.id,
                );
                const objCount = eventItems.filter((i) =>
                  locCrates.some((c) => c.id === i.crate_id),
                ).length;
                const ok = ids.length > 0;
                return (
                  <div
                    key={loc.id}
                    className={`bg-white rounded-[2rem] border-2 shadow-sm overflow-hidden ${
                      ok ? "border-indigo-100" : "border-red-200"
                    }`}
                  >
                    <div
                      className={`p-5 flex items-center gap-3 ${
                        ok ? "bg-indigo-50" : "bg-red-50"
                      }`}
                    >
                      <MapPin
                        size={20}
                        className={ok ? "text-indigo-600" : "text-red-500"}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-black text-sm uppercase italic text-slate-800 truncate">
                          {loc.event_specific_name}
                        </p>
                        <p className="text-[10px] font-bold text-slate-400">
                          {locCrates.length} caisse(s) · {objCount} objet(s)
                        </p>
                      </div>
                      {!ok && (
                        <span className="shrink-0 w-6 h-6 rounded-full bg-red-600 text-white text-xs font-black flex items-center justify-center">
                          !
                        </span>
                      )}
                    </div>

                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap gap-2">
                        {assigned.length === 0 && (
                          <p className="text-xs font-bold text-red-500">
                            Aucun responsable
                          </p>
                        )}
                        {assigned.map((st) => (
                          <span
                            key={st.id}
                            className="flex items-center gap-1.5 pl-3 pr-1 py-1 rounded-xl bg-indigo-600 text-white text-[11px] font-black"
                          >
                            <Users size={12} /> {st.name}
                            {!isEventValidated && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateLocationStaff(
                                    loc,
                                    ids.filter((x) => x !== Number(st.id)),
                                  )
                                }
                                className="p-0.5 rounded-lg hover:bg-white/20"
                                title="Retirer"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>

                      {!isEventValidated && available.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            updateLocationStaff(loc, [
                              ...ids,
                              Number(e.target.value),
                            ]);
                          }}
                          className="w-full px-4 py-3 rounded-xl bg-slate-50 border-2 border-slate-100 font-bold text-sm outline-none focus:border-indigo-500 cursor-pointer"
                        >
                          <option value="">+ Ajouter un responsable…</option>
                          {available.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name}
                            </option>
                          ))}
                        </select>
                      )}

                      {locCrates.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-50">
                          {locCrates.map((c) => (
                            <span
                              key={c.id}
                              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 text-[10px] font-black uppercase text-slate-500"
                            >
                              <Box size={10} className="text-amber-500" />
                              {c.crate_label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default EventLogisticsView;
