import { FACTIONS } from "./factions.js";
import { dayOfYearToDateStr } from "./config.js";
import {
  BUILDINGS,
  createFactionState,
  isTileInWinter,
  canClaimTile,
  getClaimCost,
  claimTile,
  getAvailableBuildings,
  constructBuilding,
  findPowerSourceNeighbor,
  buildPowerLine,
  recalculatePowerGrids,
  canAfford,
  evaluateTradeOffer,
} from "./economy.js";

export class Simulation {
  constructor(grid) {
    this.grid = grid;
    this.year = 2042;
    this.dayOfYear = 315; // Nov 11, 2042 (Year 16 Post-Flare)
    this.totalDays = 0;

    this.speed = 0; // 0=Paused, 1=Normal, 2=Fast, 4=Ultra
    this.dayAccum = 0;
    this.playerFactionId = null;

    this.factions = {};
    this.treaties = []; // { id, a, b, aGives, bGives, amount, weeksLeft }
    this.chronicle = []; // Recent world events
    this.onUpdate = null;
    this.onMapDirty = null;

    this.initFactions();
    this.recomputeStats(false);
  }

  initFactions() {
    const ids = Object.keys(FACTIONS);
    for (const id of ids) {
      this.factions[id] = createFactionState(id);
    }

    // Seed lore-accurate starting diplomatic relations
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        this.factions[a].relations[b] = 10;
      }
    }
    const setRel = (a, b, val) => {
      if (this.factions[a] && this.factions[b]) {
        this.factions[a].relations[b] = val;
        this.factions[b].relations[a] = val;
      }
    };
    setRel("cla", "innu", -28);         // Gull Island & Lake Melville skirmishes
    setRel("innu", "iron_rail", -20);   // Schefferville / interior tension
    setRel("innu", "nunatsiavut", -12); // Natuashish resource competition
    setRel("cla", "iron_rail", 22);     // Rail & hydro interdependence
    setRel("west_coast", "cape_breton", 28); // Cabot Strait trade lifeline
    setRel("avalon", "south_coast", 24);
    setRel("avalon", "gander_junta", -15);
    setRel("pei", "acadia", 35);
    setRel("acadia", "gaspe", 30);
    setRel("gulf_freeholders", "south_coast", 32);

    // Normalize initial power links & pools
    recalculatePowerGrids(this.grid);
    this.addChronicle("Year 16 Post-Flare begins. Select a regional power to lead.", "system");
  }

  selectPlayer(factionId) {
    this.playerFactionId = factionId;
    const f = this.factions[factionId];
    this.addChronicle(`You have assumed leadership of the ${f.name}.`, "player");
    this.onUpdate?.();
  }

  setSpeed(speed) {
    this.speed = speed;
    this.onUpdate?.();
  }

  getSeasonName() {
    const d = this.dayOfYear;
    if (d >= 335 || d < 75) return "Winter";
    if (d < 155) return "Spring";
    if (d < 255) return "Summer";
    return "Autumn";
  }

  getDateString() {
    return `${dayOfYearToDateStr(this.dayOfYear)}, ${this.year}`;
  }

  addChronicle(text, kind = "world") {
    this.chronicle.unshift({
      date: this.getDateString(),
      text,
      kind,
    });
    if (this.chronicle.length > 45) this.chronicle.pop();
  }

  /** Called every animation frame with delta time in seconds */
  update(dt) {
    if (this.speed <= 0) return false;
    const daysPerSec = this.speed === 1 ? 1.5 : this.speed === 2 ? 4.0 : 10.0;
    this.dayAccum += dt * daysPerSec;

    let ticked = false;
    while (this.dayAccum >= 1) {
      this.dayAccum -= 1;
      this.stepDay();
      ticked = true;
    }
    return ticked;
  }

  stepDay() {
    this.dayOfYear++;
    this.totalDays++;
    if (this.dayOfYear > 365) {
      this.dayOfYear = 1;
      this.year++;
      this.addChronicle(`Year ${this.year} dawns across the North Atlantic.`, "system");
    }

    // Seasonal milestone notifications
    if (this.dayOfYear === 335) {
      this.addChronicle("Winter freeze-up grips the Gulf. Heating demand spikes.", "crisis");
    } else if (this.dayOfYear === 120) {
      this.addChronicle("Spring thaw opens coastal harbours and Gulf shipping lanes.", "world");
    }

    // Full economic, population & AI tick every 7 in-game days
    if (this.totalDays % 7 === 0) {
      this.stepWeek();
    }
    this.onUpdate?.();
  }

  stepWeek() {
    recalculatePowerGrids(this.grid);
    const mapChanged = this.recomputeStats(true);
    this.processTreaties();
    this.processMigration();
    const aiChanged = this.runAITick();

    if (mapChanged || aiChanged) {
      recalculatePowerGrids(this.grid);
      this.onMapDirty?.();
    }
  }

  /**
   * Computes production, winter consumption, power balance & cohesion for every polity.
   * If `applyToStock` is true, applies weekly flows and population adjustments.
   */
  recomputeStats(applyToStock) {
    for (const f of Object.values(this.factions)) {
      f.net = { food: 0, fuel: 0, timber: 0, metals: 0 };
      f.powerGenMW = 0;
      f.powerDemandMW = 0;
      f.totalPop = 0;
      f.tileCount = 0;
    }

    for (const tile of this.grid.tiles) {
      if (tile.isOuterFog) continue;
      const fid = tile.dynamic.owner;
      if (!fid || !this.factions[fid]) continue;

      const f = this.factions[fid];
      const winter = isTileInWinter(tile, this.dayOfYear);
      const res = tile.dynamic.resources;
      const pop = tile.dynamic.population;

      f.tileCount++;
      f.totalPop += pop;
      f.powerGenMW += tile.dynamic.powerMW || 0;
      f.powerDemandMW += tile.dynamic.powerDemandMW || 0;

      // Baseline natural yields scaled by season & settlement labour
      const labourMod = Math.min(1.6, 0.35 + pop / 900);
      const winterAgMod = winter ? 0.25 : 1.15;
      const winterFishMod = winter ? 0.55 : 1.0;

      let foodProd =
        (res.arable * 0.085 * winterAgMod + res.fish * 0.065 * winterFishMod) * labourMod;
      let timberProd = res.timber * 0.055 * labourMod;
      let fuelProd =
        (res.coal * 0.16 + res.timber * 0.03) * labourMod;
      let metalsProd =
        (res.iron * 0.11 + res.copper * 0.075 + res.gold * 0.06) * labourMod;

      // Regional lore bonuses
      if (fid === "saint_john" && tile.static.name.includes("Saint John")) fuelProd += 28;
      if (fid === "gulf_freeholders") foodProd *= 1.2; // Salt curing reduces spoilage
      if (fid === "cape_breton" && res.coal >= 50) fuelProd += 14;

      // Add constructed buildings on tile
      const powerRatio =
        tile.dynamic.powerDemandMW > 0
          ? Math.min(1.25, 0.7 + (tile.dynamic.powerMW / tile.dynamic.powerDemandMW) * 0.4)
          : 1.0;

      for (const bid of tile.dynamic.buildings || []) {
        const bp = BUILDINGS[bid];
        if (!bp) continue;
        if (bp.output.food) foodProd += bp.output.food * (bid === "farm" && winter ? 0.45 : 1.0);
        if (bp.output.timber) timberProd += bp.output.timber;
        if (bp.output.fuel) fuelProd += bp.output.fuel * (bid === "mine" ? (res.coal >= 40 ? 1.5 : 0.2) : 1.0);
        if (bp.output.metals) metalsProd += bp.output.metals * powerRatio;
        if (bp.upkeep.fuel) fuelProd -= bp.upkeep.fuel;
        if (bp.upkeep.food) foodProd -= bp.upkeep.food;
      }

      // Population consumption (winter heating spikes hard in southern/unhardened towns)
      const foodUse = pop * 0.0085;
      const fuelUse = pop * (winter ? 0.0115 * f.coldFactor : 0.0022);

      f.net.food += foodProd - foodUse;
      f.net.fuel += fuelProd - fuelUse;
      f.net.timber += timberProd;
      f.net.metals += metalsProd;

      // Weekly population growth / winter attrition per tile
      if (applyToStock && pop > 0) {
        const starving = f.stock.food <= 5 && f.net.food < 0;
        const freezing = winter && f.stock.fuel <= 5 && f.net.fuel < 0;
        if (starving || freezing) {
          const loss = Math.max(1, Math.round(pop * (starving && freezing ? 0.014 : 0.007)));
          tile.dynamic.population = Math.max(0, pop - loss);
        } else if (f.cohesion >= 65 && tile.static.town) {
          const gain = Math.round(pop * 0.0018);
          tile.dynamic.population += gain;
        }
        tile.dynamic.powerDemandMW = +(tile.dynamic.population / 520).toFixed(1);
      }
    }

    // Apply net weekly flows & cohesion shifts
    if (applyToStock) {
      for (const f of Object.values(this.factions)) {
        for (const k of ["food", "fuel", "timber", "metals"]) {
          f.net[k] = +f.net[k].toFixed(1);
          f.stock[k] = Math.max(0, Math.round(f.stock[k] + f.net[k]));
        }

        // Cohesion responds to heat, food, and electrical grid coverage
        let cohDelta = 0.25;
        if (f.stock.food <= 5 && f.net.food < 0) cohDelta -= 2.2;
        if (f.stock.fuel <= 5 && f.net.fuel < 0) cohDelta -= 2.4;
        const gridRatio = f.powerDemandMW > 0 ? f.powerGenMW / f.powerDemandMW : 1;
        if (gridRatio >= 0.85) cohDelta += 0.45;
        else if (gridRatio < 0.25 && f.totalPop > 2500) cohDelta -= 0.7;

        f.cohesion = Math.max(10, Math.min(100, +(f.cohesion + cohDelta).toFixed(1)));
      }
    } else {
      for (const f of Object.values(this.factions)) {
        for (const k of ["food", "fuel", "timber", "metals"]) {
          f.net[k] = +f.net[k].toFixed(1);
        }
      }
    }

    return false;
  }

  /** Execute active bilateral resource trade treaties each week */
  processTreaties() {
    const active = [];
    for (const tr of this.treaties) {
      const fa = this.factions[tr.a];
      const fb = this.factions[tr.b];
      if (!fa || !fb) continue;

      const amtA = Math.min(tr.amount, fa.stock[tr.aGives]);
      const amtB = Math.min(tr.amount, fb.stock[tr.bGives]);
      fa.stock[tr.aGives] -= amtA;
      fb.stock[tr.aGives] += amtA;
      fb.stock[tr.bGives] -= amtB;
      fa.stock[tr.bGives] += amtB;

      // Mutual trade steadily builds trust
      fa.relations[tr.b] = Math.min(100, (fa.relations[tr.b] || 0) + 0.6);
      fb.relations[tr.a] = Math.min(100, (fb.relations[tr.a] || 0) + 0.6);

      tr.weeksLeft--;
      if (tr.weeksLeft > 0) {
        active.push(tr);
      } else {
        this.addChronicle(`Trade treaty between ${fa.shortName} and ${fb.shortName} expired.`, "diplomacy");
      }
    }
    this.treaties = active;
  }

  /** Subtle realistic migration (mainland -> PEI breadbasket & Cape Breton coal seams) */
  processMigration() {
    if (this.totalDays % 28 !== 0) return; // Monthly migration wave
    const pei = this.factions.pei;
    if (pei && pei.stock.food > 220) {
      const peiTown = this.grid.tiles.find(
        (t) => t.dynamic.owner === "pei" && t.static.name.includes("Charlottetown")
      );
      if (peiTown) {
        peiTown.dynamic.population += 35;
        pei.cohesion = Math.max(25, +(pei.cohesion - 0.5).toFixed(1));
      }
    }
  }

  /** Need-driven AI loop: builds to cover deficits, wires power, and claims strategic frontiers */
  runAITick() {
    let mapChanged = false;
    const ids = Object.keys(this.factions);

    for (const fid of ids) {
      if (fid === this.playerFactionId) continue;
      // Stagger AI actions so the world evolves organically rather than all on the same week
      if (Math.random() > 0.32) continue;

      const f = this.factions[fid];
      const owned = this.grid.tiles.filter((t) => t.dynamic.owner === fid && !t.isOuterFog);
      if (!owned.length) continue;

      // 1. Prioritize solving severe deficits with tile buildings
      const needFood = f.net.food < 10 || f.stock.food < 120;
      const needFuel = f.net.fuel < 8 || f.stock.fuel < 120;
      const needPower = f.powerGenMW < f.powerDemandMW * 0.75;
      const needMetals = f.net.metals < 6 || f.stock.metals < 100;

      const targetOrder = [];
      if (needFood) targetOrder.push("fishery", "farm");
      if (needFuel) targetOrder.push("mine", "sawmill");
      if (needPower) targetOrder.push("mega_restore", "micro_hydro", "wind_repair", "diesel_gen");
      if (needMetals) targetOrder.push("salvage", "mine");
      targetOrder.push("sawmill", "fishery", "micro_hydro");

      let acted = false;
      for (const bid of targetOrder) {
        const bp = BUILDINGS[bid];
        if (!canAfford(f, bp.cost)) continue;
        const cand = owned.find(
          (t) => !(t.dynamic.buildings || []).includes(bid) && bp.canBuild(t)
        );
        if (cand) {
          const res = constructBuilding(f, cand, bid);
          if (res.ok) {
            acted = true;
            if (bid === "mega_restore") {
              this.addChronicle(
                `${f.shortName} black-started ${cand.static.name} (+85 MW)!`,
                "grid"
              );
              mapChanged = true;
            }
            break;
          }
        }
      }

      // 2. Wire an adjacent owned town onto an existing power grid
      if (!acted && f.stock.metals >= 70 && f.stock.timber >= 60) {
        const unpowered = owned.find(
          (t) => t.dynamic.population > 250 && findPowerSourceNeighbor(this.grid, fid, t)
        );
        if (unpowered) {
          const res = buildPowerLine(this.grid, f, unpowered);
          if (res.ok) {
            this.addChronicle(
              `${f.shortName} wired ${unpowered.static.name} into its local grid.`,
              "grid"
            );
            mapChanged = true;
            acted = true;
          }
        }
      }

      // 3. Opportunistically claim valuable adjacent frontier tiles
      if (!acted && f.cohesion >= 60 && f.stock.food > 120 && f.stock.timber > 90) {
        const candidates = [];
        for (const t of owned) {
          for (const nb of this.grid.getNeighbors(t)) {
            if (nb && !nb.isOuterFog && !nb.dynamic.owner) {
              candidates.push(nb);
            }
          }
        }
        if (candidates.length) {
          // Score frontier tiles by landmark, town, gold/hydro/coal/arable wealth
          candidates.sort((a, b) => this.scoreFrontierTile(b, f) - this.scoreFrontierTile(a, f));
          const best = candidates[0];
          const cost = getClaimCost(best);
          if (canAfford(f, cost)) {
            const res = claimTile(this.grid, f, best);
            if (res.ok) {
              this.addChronicle(
                `${f.shortName} expanded into ${best.static.name}.`,
                "world"
              );
              mapChanged = true;
            }
          }
        }
      }
    }

    return mapChanged;
  }

  scoreFrontierTile(tile, faction) {
    let score = tile.static.town ? 45 : 10;
    if (tile.static.landmark) score += 70;
    if (tile.static.region === "Halifax Exclusion Zone") score += 40;
    const r = tile.dynamic.resources;
    if (faction.net.food < 15) score += r.arable * 0.7 + r.fish * 0.5;
    if (faction.net.fuel < 15) score += r.coal * 1.1 + r.timber * 0.4;
    score += r.hydro * 0.5 + r.gold * 0.6 + r.copper * 0.5;
    return score;
  }

  // ================= PLAYER ACTIONS =================

  playerClaimTile(tile) {
    if (!this.playerFactionId) return { ok: false, reason: "Select a regional power first." };
    const f = this.factions[this.playerFactionId];
    const res = claimTile(this.grid, f, tile);
    if (res.ok) {
      this.addChronicle(
        `${f.shortName} claimed ${tile.static.name} (${res.method}).`,
        "player"
      );
      this.recomputeStats(false);
      this.onMapDirty?.();
      this.onUpdate?.();
    }
    return res;
  }

  playerBuild(tile, buildingId) {
    if (!this.playerFactionId) return { ok: false, reason: "Select a regional power first." };
    const f = this.factions[this.playerFactionId];
    const res = constructBuilding(f, tile, buildingId);
    if (res.ok) {
      recalculatePowerGrids(this.grid);
      this.recomputeStats(false);
      this.addChronicle(
        `Constructed ${res.building.name} in ${tile.static.name}.`,
        res.building.powerMW > 0 ? "grid" : "player"
      );
      this.onMapDirty?.();
      this.onUpdate?.();
    }
    return res;
  }

  playerBuildPowerLine(tile) {
    if (!this.playerFactionId) return { ok: false, reason: "Select a regional power first." };
    const f = this.factions[this.playerFactionId];
    const res = buildPowerLine(this.grid, f, tile);
    if (res.ok) {
      this.recomputeStats(false);
      this.addChronicle(
        `Energized transmission line from ${res.source.static.name} to ${tile.static.name}.`,
        "grid"
      );
      this.onMapDirty?.();
      this.onUpdate?.();
    }
    return res;
  }

  playerProposeTrade(targetId, giveRes, getRes, amount = 18) {
    if (!this.playerFactionId) return { ok: false, reason: "Select a polity first." };
    if (giveRes === getRes) return { ok: false, reason: "Choose two different resources." };

    const pf = this.factions[this.playerFactionId];
    const tf = this.factions[targetId];
    const rel = tf.relations[this.playerFactionId] || 0;

    // Limit to one active treaty per pair
    const existing = this.treaties.find(
      (t) =>
        (t.a === this.playerFactionId && t.b === targetId) ||
        (t.b === this.playerFactionId && t.a === targetId)
    );
    if (existing) {
      return { ok: false, reason: `Active treaty already running with ${tf.shortName}.` };
    }

    const check = evaluateTradeOffer(tf, getRes, giveRes, amount, rel);
    if (!check.accept) return { ok: false, reason: check.reason };

    this.treaties.push({
      id: `tr_${Date.now()}`,
      a: this.playerFactionId,
      b: targetId,
      aGives: giveRes,
      bGives: getRes,
      amount,
      weeksLeft: 26, // 6-month seasonal compact
    });

    pf.relations[targetId] = Math.min(100, (pf.relations[targetId] || 0) + 8);
    tf.relations[this.playerFactionId] = Math.min(100, rel + 8);

    this.addChronicle(
      `Signed 6-month treaty with ${tf.shortName}: ${amount} ${giveRes} ⇄ ${amount} ${getRes}/wk.`,
      "diplomacy"
    );
    this.onUpdate?.();
    return { ok: true, reason: check.reason };
  }

  playerImproveRelations(targetId) {
    if (!this.playerFactionId) return { ok: false, reason: "Select a polity first." };
    const pf = this.factions[this.playerFactionId];
    const tf = this.factions[targetId];
    if (pf.stock.food < 20) return { ok: false, reason: "Need 20 Food for envoy supplies." };
    pf.stock.food -= 20;
    pf.relations[targetId] = Math.min(100, (pf.relations[targetId] || 0) + 14);
    tf.relations[this.playerFactionId] = Math.min(100, (tf.relations[this.playerFactionId] || 0) + 14);
    this.addChronicle(`Sent diplomatic envoy to ${tf.shortName} (+14 relations).`, "diplomacy");
    this.onUpdate?.();
    return { ok: true };
  }
}
