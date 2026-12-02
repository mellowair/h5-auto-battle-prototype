import { ADVENTURE_EVENT_DATA, ATTRIBUTE_UPGRADES, CAMPFIRE_RULES, ELITE_BONUS_REWARDS, GIANT_SPINAL_FLUID, GUN_DEVIL_FRAGMENT, SKILL_DATA, TREASURE_DATA } from "./skills.js";
import { COMBAT_RULES } from "./characters.js";

const copy = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const rngIndex = (length, random) => Math.min(length - 1, Math.floor(Math.max(0, Math.min(0.999999999999, finite(random(), 0))) * length));
const has = (list, value) => Array.isArray(list) && list.includes(value);
const SINGLE_ENCOUNTER_EVENTS = new Set(["death_note", "death_note_2", "fate_gate", "fate_gate_2", "giant_encirclement", "kings_treasury", "gamble", "gamble_2", "found_money", "devil_bargain", "slot_machine"]);

function ensureRunState(state) {
  if (!state || typeof state !== "object") throw new TypeError("runCharacterState is required");
  state.learnedActiveSkills ??= [];
  state.skillLevels ??= {};
  state.passiveLevel ??= 1;
  state.bookStatAppliedIds ??= [];
  if (state.extraPassiveSkillIds?.includes("eren-coordinate") && !state.coordinateMaxHpApplied) {
    state.maxHp += 600;
    state.coordinateMaxHpApplied = true;
  }
  for (const [id, stat, amount] of [["iron-bell", "def", 30], ["armament-haki", "atk", 10]]) {
    if (state.extraPassiveSkillIds?.includes(id) && !state.bookStatAppliedIds.includes(id)) {
      state[stat] = (state[stat] ?? 0) + amount;
      state.bookStatAppliedIds.push(id);
    }
  }
  state.statOffers ??= {};
  state.rewardOffers ??= {};
  state.eventResults ??= {};
  state.consumedActions ??= [];
  state.completedCampfires ??= [];
  state.passiveUses ??= {};
  state.battleStartPassiveChecks ??= {};
  state.temporaryEffects ??= [];
  state.permanentEffects ??= [];
  for (const effect of state.permanentEffects) {
    if (effect.id === "stone_mask" && effect.lifesteal >= .4) {
      effect.lifesteal *= .25 / .4;
      effect.description = TREASURE_DATA.stone_mask.description;
    }
  }
  state.eventSeries ??= {};
  state.nextBattleSkillGuarantee ??= null;
  state.fallRockCount ??= Math.min(ADVENTURE_EVENT_DATA.fall_rock.stages.length,
    Object.values(state.eventResults).filter((event) => event.eventId === "fall_rock" && event.status === "completed").length);
  state.fallRockCompleted ??= state.fallRockCount >= ADVENTURE_EVENT_DATA.fall_rock.stages.length;
  return state;
}

export function applyPassiveBookStats(runState) {
  ensureRunState(runState);
  return runState;
}

function makeActionKey(kind, sourceId) { return `${kind}:${sourceId}`; }
function actionAvailable(state, key) { return !has(state.consumedActions, key); }
function recordAction(state, key) {
  if (!actionAvailable(state, key)) return false;
  state.consumedActions.push(key);
  return true;
}
function pickThree(random) {
  const pool = ATTRIBUTE_UPGRADES.map((entry) => entry.id);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = rngIndex(i + 1, random);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}
function getMaxHp(state) { return Math.max(1, finite(state.maxHp, finite(state.hp, 1))); }
export function hasStoneMask(state) { return Boolean(state?.permanentEffects?.some((effect) => effect.id === "stone_mask")); }

export function applyRockLeeWeight(state, effect) {
  if (effect?.id !== "rock_lee_weights") return effect;
  const loss = Math.max(0, (state.spd ?? 0) - Math.floor((state.spd ?? 0) * .9));
  state.spd = Math.max(0, state.spd - loss);
  effect.spd = -loss;
  effect.weightInitialSpdLoss = loss;
  return effect;
}

export function createRunCharacterState(character, initialSkillId) {
  if (!character?.id) throw new TypeError("character with a stable id is required");
  const source = character.baseStats ?? {
    maxHp: character.maxHp ?? character.hp,
    atk: character.atk, def: character.def, spd: character.spd,
    critRate: character.critRate ?? character.critChance ?? 0.05,
    critMultiplier: character.critMultiplier ?? 1.5,
  };
  const activeSkills = [...(character.activeSkills ?? (character.skill?.id ? [character.skill.id] : []))];
  // Omitted preserves the stage-one default; explicit null lets the stage-two
  // campaign defer the choice until after the entry pose.
  const skillId = initialSkillId === undefined ? activeSkills[0] ?? null : initialSkillId;
  if (skillId && !activeSkills.includes(skillId)) throw new RangeError(`skill ${skillId} is not available to ${character.id}`);
  if (skillId && SKILL_DATA[skillId]?.type !== "active") throw new RangeError(`skill ${skillId} is not an active skill`);
  const maxHp = Math.max(1, finite(source.maxHp, finite(character.hp, 1)));
  const currentHp = Math.max(0, Math.min(maxHp, finite(character.currentHp, maxHp)));
  return {
    characterId: character.id,
    role: character.role ?? "",
    position: character.position ?? character.row ?? "front",
    activeSkillPool: activeSkills,
    maxHp,
    currentHp,
    atk: Math.max(0, finite(source.atk, finite(character.atk))),
    def: Math.max(0, finite(source.def, finite(character.def))),
    spd: Math.max(0, finite(source.spd, finite(character.spd))),
    critRate: Math.max(0, finite(source.critRate, 0.05)),
    critMultiplier: Math.max(1, finite(source.critMultiplier, 1.5)),
    learnedActiveSkills: skillId ? [skillId] : [],
    passiveSkillId: character.passiveSkillId ?? null,
    passiveLevel: 1,
    skillLevels: skillId ? { [skillId]: 1 } : {},
    statOffers: {}, rewardOffers: {}, eventResults: {}, consumedActions: [],
    statPointChoices: { maxHp: 0, atk: 0, def: 0, spd: 0 },
    completedCampfires: [], passiveUses: {}, battleStartPassiveChecks: {}, skillHistory: [], temporaryEffects: [],
    fallRockCount: 0, fallRockCompleted: false, permanentEffects: [], eventSeries: {},
  };
}

export function getTreasureCombatModifiers(runState) {
  ensureRunState(runState);
  const modifiers = { damageReduction: 0, dodgeRateBonus: 0, skillDodgeRateBonus: 0, lifesteal: 0, normalAttackCurrentHpRatio: 0, unavoidableAttack: false };
  for (const effect of runState.permanentEffects) {
    if (effect.id === "six_ear_true_form") {
      modifiers.unavoidableAttack = true;
      modifiers.skillDodgeRateBonus += effect.skillDodgeRateBonus ?? .05;
    }
    const treasure = TREASURE_DATA[effect.id];
    if (!treasure) continue;
    modifiers.damageReduction += effect.damageReduction ?? treasure.damageReduction ?? 0;
    modifiers.dodgeRateBonus += effect.dodgeRateBonus ?? treasure.dodgeRateBonus ?? 0;
    modifiers.lifesteal += effect.lifesteal ?? treasure.lifesteal ?? 0;
    modifiers.normalAttackCurrentHpRatio += treasure.normalAttackCurrentHpRatio ?? 0;
  }
  return modifiers;
}

export function createTreasureOffer(runState, sourceId, tier, random = Math.random) {
  ensureRunState(runState);
  const record = runState.eventResults[sourceId];
  if (record?.eventId !== "kings_treasury" || !["small", "royal"].includes(tier)) return false;
  if (record.data.treasureOffer) return copy(record.data.treasureOffer);
  const grade = { small: "common", royal: "legendary" }[tier];
  const pool = Object.values(TREASURE_DATA).filter((treasure) => treasure.grade === grade && treasure.rewardPool !== false).map((treasure) => treasure.id);
  if (pool.length < 2) return false;
  const choices = [];
  while (choices.length < 2) choices.push(pool.splice(rngIndex(pool.length, random), 1)[0]);
  record.data.treasureOffer = { tier, choices, claimed: false };
  return copy(record.data.treasureOffer);
}

export function claimTreasure(runState, sourceId, treasureId, recipientState, recipientId) {
  ensureRunState(runState);
  ensureRunState(recipientState);
  const record = runState.eventResults[sourceId];
  const offer = record?.data?.treasureOffer;
  const treasure = TREASURE_DATA[treasureId];
  if (record?.eventId !== "kings_treasury" || !offer || offer.claimed ||
    !offer.choices.includes(treasureId) || treasure?.grade !== { small: "common", royal: "legendary" }[offer.tier] ||
    !["awaiting_treasure", "awaiting_reward"].includes(record.status) || !recipientId ||
    recipientState.characterId !== recipientId) return false;
  const key = makeActionKey("treasure", sourceId);
  if (!recordAction(recipientState, key)) return false;
  const specialPreview = treasureId === "sukuna_finger"
    ? previewGrowingDrop(recipientState, treasureId, record.data.stageId ?? 1) : null;
  const gains = specialPreview ? { atk: specialPreview.atk, maxHp: specialPreview.maxHp }
    : Object.fromEntries(["atk", "maxHp", "spd", "damageReduction", "dodgeRateBonus", "critRateBonus", "lifesteal"]
      .filter((stat) => Number.isFinite(treasure[stat]))
      .map((stat) => [stat, treasure[stat]]));
  if (gains.atk) recipientState.atk += gains.atk;
  if (gains.spd) recipientState.spd += gains.spd;
  if (gains.maxHp) recipientState.maxHp = Math.max(1, recipientState.maxHp + gains.maxHp);
  recipientState.currentHp = Math.min(recipientState.currentHp, recipientState.maxHp);
  if (gains.critRateBonus) recipientState.critRate = Math.min(COMBAT_RULES.maxCritChance, recipientState.critRate + gains.critRateBonus);
  const effect = { id: treasure.id, name: treasure.name,
    description: specialPreview?.description ?? treasure.description, sourceId, sourceLabel: "王之宝库奇遇", stageId: record.data.stageId ?? 1, acquisitionCount: recipientState.permanentEffects.filter((effect) => effect.id === treasureId).length + 1, ...gains };
  recipientState.permanentEffects.push(applyRockLeeWeight(recipientState, effect));
  offer.claimed = true;
  offer.treasureId = treasureId;
  offer.recipientId = recipientId;
  if (record.status === "awaiting_treasure") record.status = "completed";
  return { treasureId, recipientId, name: treasure.name, currentHp: recipientState.currentHp, maxHp: recipientState.maxHp };
}

export function grantEventTreasure(member, sourceId, treasureId, stageId, sourceLabel) {
  const before = member.permanentEffects.length;
  let result;
  if (treasureId === GIANT_SPINAL_FLUID.id) result = grantGiantSpinalFluid(member, sourceId, stageId);
  else if (treasureId === GUN_DEVIL_FRAGMENT.id) result = grantGunDevilFragment(member, sourceId, stageId);
  else if (treasureId === "sukuna_finger") result = grantEliteSukunaFinger(member, sourceId, stageId);
  else if (["quinque_guard", "quinque_crit"].includes(treasureId)) result = grantQuinque(member, sourceId, treasureId);
  else if (treasureId === "drip_coffee") result = grantAdventureSpecialReward(member, sourceId, treasureId);
  else if (TREASURE_DATA[treasureId]?.grade === "rare") {
    const treasure = TREASURE_DATA[treasureId];
    if (!recordAction(member, makeActionKey("rare-treasure", sourceId))) return false;
    result = { id: treasure.id, name: treasure.name, description: treasure.description,
      sourceId, sourceLabel, stageId, acquisitionCount: member.permanentEffects.filter((effect) => effect.id === treasureId).length + 1 };
    member.permanentEffects.push(result);
  }
  else {
    const treasure = TREASURE_DATA[treasureId];
    if (!treasure) return false;
    const key = `${sourceId}:treasure`;
    member.eventResults[key] = { eventId: "kings_treasury", status: "awaiting_treasure", data: {
      stageId, treasureOffer: { tier: treasure.grade === "common" ? "small" : "royal", choices: [treasureId], claimed: false } } };
    result = claimTreasure(member, key, treasureId, member, member.characterId);
    delete member.eventResults[key];
  }
  if (!result) return false;
  const effect = member.permanentEffects.slice(before).find((entry) => entry.id === treasureId);
  if (effect) { effect.sourceId = sourceId; effect.sourceLabel = sourceLabel; effect.stageId = stageId; }
  return result;
}

function grantGambleTreasure(member, sourceId, treasureId, stageId) {
  const treasure = TREASURE_DATA[treasureId];
  if (treasureId === GIANT_SPINAL_FLUID.id) return grantGiantSpinalFluid(member, sourceId, stageId);
  if (treasureId === GUN_DEVIL_FRAGMENT.id) return grantGunDevilFragment(member, sourceId, stageId);
  if (treasureId === TREASURE_DATA.sukuna_finger.id) return grantEliteSukunaFinger(member, sourceId, stageId);
  if (!treasure || !["magic_conch", "odm_gear"].includes(treasureId) ||
      !recordAction(member, makeActionKey(`gamble-treasure:${treasureId}`, sourceId))) return false;
  const gains = Object.fromEntries(["damageReduction", "dodgeRateBonus", "critRateBonus"]
    .filter((stat) => Number.isFinite(treasure[stat]))
    .map((stat) => [stat, treasure[stat]]));
  if (gains.critRateBonus) member.critRate = Math.min(COMBAT_RULES.maxCritChance, member.critRate + gains.critRateBonus);
  const effect = { id: treasure.id, name: treasure.name, sourceId,
    description: treasure.description, ...gains };
  member.permanentEffects.push(effect);
  return effect;
}

function revokeGambleWin(member, sourceId, previous, encounter = 2) {
  if (!previous.success) return null;
  if (previous.change.skillId) {
    const { skillId, skillName, previousLevel, attackGain } = previous.change;
    const fromLevel = member.skillLevels[skillId] ?? previous.change.level;
    member.skillLevels[skillId] = Math.max(previousLevel, fromLevel - 1);
    member.atk = Math.max(0, member.atk - (attackGain ?? 0));
    const upgradeSource = `${sourceId}:round:${previous.round}`;
    member.skillHistory = member.skillHistory.filter((entry) =>
      !(entry.skillId === skillId && entry.sourceId === upgradeSource));
    member.consumedActions = member.consumedActions.filter((key) =>
      key !== `skill:${skillId}:${upgradeSource}`);
    return { encounter, recipientId: member.characterId, round: previous.round, skillId, skillName,
      fromLevel, toLevel: member.skillLevels[skillId], attackGain: attackGain ?? 0 };
  }
  if (previous.change.stat) {
    const { stat, amount } = previous.change;
    member[stat] = Math.max(0, member[stat] - amount);
    return { encounter, recipientId: member.characterId, round: previous.round, stat, amount };
  }
  return null;
}

function revokeFirstGambleGains(firstRecord, member, revokedBy) {
  if (!firstRecord || firstRecord.data.gainsRevokedBy) return [];
  const alreadyRevoked = new Set(firstRecord.data.rounds.find((round) => round.round === 3 && !round.success)
    ?.revoked?.map((entry) => entry.round) ?? []);
  const revoked = [...firstRecord.data.rounds].reverse()
    .filter((round) => !alreadyRevoked.has(round.round))
    .map((round) => revokeGambleWin(member, firstRecord.sourceId, round, 1)).filter(Boolean).reverse();
  for (const treasure of firstRecord.result?.treasures ?? []) {
    const index = member.permanentEffects.findIndex((effect) =>
      effect.id === treasure.id && effect.sourceId === `${firstRecord.sourceId}:${treasure.id}`);
    if (index < 0) continue;
    const [effect] = member.permanentEffects.splice(index, 1);
    for (const stat of ["atk", "def"]) member[stat] = Math.max(0, member[stat] - (effect[stat] ?? 0));
    member.maxHp = Math.max(1, member.maxHp - (effect.maxHp ?? 0));
    member.currentHp = Math.min(member.currentHp, member.maxHp);
    if (effect.critRateBonus) member.critRate = Math.max(0, member.critRate - effect.critRateBonus);
    revoked.push({ encounter: 1, recipientId: member.characterId, treasureId: effect.id, treasureName: effect.name });
  }
  firstRecord.data.gainsRevokedBy = revokedBy;
  return revoked;
}

export function getSkillAtLevel(runState, skillId) {
  ensureRunState(runState);
  const config = SKILL_DATA[skillId];
  if (!config || config.type !== "active" || !has(runState.learnedActiveSkills, skillId)) return null;
  const level = runState.skillLevels[skillId] ?? 1;
  const effect = config.levels[level];
  return effect ? { ...copy(config), ...copy(effect), level } : null;
}

export function upgradePassiveSkill(runState, sourceId) {
  ensureRunState(runState);
  const skill = SKILL_DATA[runState.passiveSkillId];
  const key = makeActionKey("passive-upgrade", sourceId);
  if (!skill?.passive || !skill.levels?.[2] || (runState.passiveLevel ?? 1) !== 1 ||
      (skill.maxLevel ?? 1) < 2 || !recordAction(runState, key)) return false;
  runState.passiveLevel = 2;
  const maxHpBonus = skill.levels[2]?.maxHpBonus ?? 0;
  if (maxHpBonus) runState.maxHp += maxHpBonus;
  runState.currentHp = Math.min(runState.currentHp, runState.maxHp);
  return { skillId: skill.id, level: 2, maxHpBonus };
}

export function getUpgradeableSkills(runState) {
  ensureRunState(runState);
  return runState.learnedActiveSkills.filter((id) => {
    const config = SKILL_DATA[id];
    const cap = id === "journey-west" && runState.evolution?.phase !== 2 ? 10 : config?.maxLevel;
    return config?.type === "active" && (runState.skillLevels[id] ?? 1) < cap;
  });
}

export function getUnlearnedActiveSkills(runState) {
  ensureRunState(runState);
  return runState.activeSkillPool.filter((id) => SKILL_DATA[id]?.type === "active" && !has(runState.learnedActiveSkills, id));
}

// A training opportunity upgrades an existing skill first; once every learned
// skill is capped, it can teach an unlearned active skill at Lv.1.
export function getSkillTrainingChoices(runState) {
  const upgradeable = getUpgradeableSkills(runState);
  return upgradeable.length ? upgradeable : getUnlearnedActiveSkills(runState);
}

export function canDeclineNewSkill(runState) {
  ensureRunState(runState);
  return runState.learnedActiveSkills.length > 0 && getUpgradeableSkills(runState).length === 0 && getUnlearnedActiveSkills(runState).length > 0;
}

function applySkillTraining(runState, skillId, sourceId) {
  return getUpgradeableSkills(runState).length
    ? upgradeActiveSkill(runState, skillId, sourceId)
    : learnActiveSkill(runState, skillId, sourceId);
}

export function getAvailableAdventureEventIds(runState, step = 1, partyStates = [runState], stageId = 1) {
  ensureRunState(runState);
  const series = runState.eventSeries;
  const encountered = new Set(Object.values(runState.eventResults).map((record) => record.eventId));
  const eligible = (key, chapter, extra = true) => {
    const progress = series[key] ?? {};
    if (progress.permanentExcluded || progress.blockedStageId === stageId || !extra) return false;
    return chapter === 1 ? !progress.chapter1Completed : progress.chapter1Completed && !progress.chapter2Completed;
  };
  const sea = series.sea ?? {};
  return Object.keys(ADVENTURE_EVENT_DATA).filter((eventId) =>
    !ADVENTURE_EVENT_DATA[eventId].containsBattle
    && (!SINGLE_ENCOUNTER_EVENTS.has(eventId) || !encountered.has(eventId))
    && (eventId !== "gamble" || !encountered.has("gamble_2"))
    && (eventId !== "gamble_2" || Object.values(runState.eventResults).some((record) =>
      record.eventId === "gamble" && record.status === "completed" && record.data.stageId < stageId) &&
      !Object.values(runState.eventResults).some((record) => record.eventId === "gamble_2"))
    && (eventId !== "kings_treasury" || stageId === 2)
    && (eventId !== "slot_machine" || stageId >= 3)
    && (stageId !== 3 || eventId !== "giant_encirclement")
    && (eventId !== "death_note_2" || Boolean(series.deathNote?.sequelUnlocked) && !series.deathNote?.chapter2Completed)
    && (eventId !== "fate_gate_2" || Boolean(series.fateGate?.sequelUnlocked) && !series.fateGate?.chapter2Completed)
    && (eventId !== "giant_encirclement" || step >= 8)
    && (eventId !== "scroll" || eligible("scroll", 1, partyStates.some((state) => getUnlearnedActiveSkills(state).length > 0)))
    && (eventId !== "old_scroll_2" || eligible("scroll", 2, partyStates.some((state) =>
      state.learnedActiveSkills.some((id) => (state.skillLevels[id] ?? 0) >= 4))))
    && (eventId !== "coffee_shop" || eligible("anteiku", 1))
    && (eventId !== "anteiku_2" || eligible("anteiku", 2, stageId >= 2 && stageId <= 3 && Boolean(series.anteiku?.chapter2Unlocked)))
    && eventId !== "anteiku_3"
    && (eventId !== "big_rock" || eligible("rock", 1))
    && (eventId !== "giant_rock_2" || eligible("rock", 2, stageId >= 2 && Boolean(series.rock?.chapter2Unlocked)))
    && (eventId !== "fall_rock" || (!runState.fallRockCompleted && runState.fallRockCount < ADVENTURE_EVENT_DATA.fall_rock.stages.length))
    && (eventId !== "sea_beyond" || eligible("sea", 1) && !Object.values(runState.eventResults).some((event) => event.eventId === "sea_beyond"))
    && (eventId !== "sea_beyond_2" || eligible("sea", 2, (sea.rewards?.length ?? 0) > 0)));
}

export function chooseAdventureEventId(runState, random = Math.random, step = 1, partyStates = [runState], stageId = 1, excludedIds = []) {
  const ids = getAvailableAdventureEventIds(runState, step, partyStates, stageId).filter((id) => !excludedIds.includes(id));
  if (stageId >= 2 && ids.length > 1) {
    const chosenInStageOne = (chapterId, firstId, choiceId) => ids.includes(chapterId) &&
      Object.values(runState.eventResults).some((record) => record.eventId === firstId &&
        (record.data?.stageId ?? 1) === 1 && record.data?.choiceId === choiceId && record.status === "completed");
    const boosted = new Set([
      ...(chosenInStageOne("anteiku_2", "coffee_shop", "coffee_help") ? ["anteiku_2"] : []),
      ...(chosenInStageOne("giant_rock_2", "big_rock", "rock_move") ? ["giant_rock_2"] : []),
    ]);
    if (boosted.size && boosted.size < ids.length) {
      // Keep one candidate per event series. Add 10 percentage points to each
      // eligible sequel's 1/N chance, while preserving a total probability of 1.
      const sequelChance = Math.min(1 / boosted.size, 1 / ids.length + .10);
      const otherChance = (1 - boosted.size * sequelChance) / (ids.length - boosted.size);
      let roll = Math.max(0, Math.min(0.999999999999, finite(random(), 0)));
      for (const id of ids) {
        roll -= boosted.has(id) ? sequelChance : otherChance;
        if (roll < 0) return id;
      }
      return ids.at(-1);
    }
  }
  return ids[rngIndex(ids.length, random)] ?? null;
}

function hasTemporaryDuration(effect) {
  return (effect.roundsRemaining ?? effect.battlesRemaining ?? 0) > 0;
}

export function getTemporaryCombatModifiers(runState) {
  ensureRunState(runState);
  return runState.temporaryEffects.reduce((modifiers, effect) => {
    if (hasTemporaryDuration(effect) && (effect.stat === "spd" || effect.stat === "def")) modifiers[effect.stat] += effect.amount;
    if (hasTemporaryDuration(effect) && effect.effectKind === "attack_multiplier") modifiers.atkMultiplier *= effect.multiplier ?? 1;
    if (hasTemporaryDuration(effect) && effect.effectKind === "damage_taken_multiplier") modifiers.damageTakenMultiplier *= effect.multiplier ?? 1;
    if (hasTemporaryDuration(effect) && effect.effectKind === "damage_dealt_multiplier") modifiers.damageDealtMultiplier *= effect.multiplier ?? 1;
    return modifiers;
  }, { spd: 0, def: 0, atkMultiplier: 1, damageTakenMultiplier: 1, damageDealtMultiplier: 1 });
}

export function getTemporaryEffects(runState) {
  ensureRunState(runState);
  return copy(runState.temporaryEffects.filter(hasTemporaryDuration));
}

export function getTemporaryEffectDisplayRows(runState) {
  const statNames = { atk: "攻击", def: "防御", spd: "速度", maxHp: "最大生命" };
  return getTemporaryEffects(runState).map((effect) => {
    const isAttackMultiplier = effect.effectKind === "attack_multiplier";
    const isDamageTaken = effect.effectKind === "damage_taken_multiplier";
    const isDamageDealt = effect.effectKind === "damage_dealt_multiplier";
    return {
      id: effect.statusId ?? (effect.name === "巨石减益" ? "big_rock" : effect.name === "咖啡店增益" ? "coffee_shop" : null),
      name: effect.name ?? "临时效果",
      statName: isAttackMultiplier ? "攻击" : isDamageTaken ? "受到伤害" : isDamageDealt ? "造成伤害" : statNames[effect.stat] ?? effect.stat,
      amount: effect.amount,
      amountText: isAttackMultiplier || isDamageTaken || isDamageDealt
        ? `×${effect.multiplier ?? 1}`
        : `${effect.amount > 0 ? "+" : ""}${effect.amount}`,
      durationText: effect.roundsRemaining > 0
        ? `剩余 ${effect.roundsRemaining} 个战斗回合`
        : effect.stat === "def" && effect.battlesRemaining === 1
        ? "下一场战斗生效"
        : `剩余 ${effect.battlesRemaining} 场战斗`,
      polarity: isAttackMultiplier || isDamageTaken || effect.amount < 0 ? "debuff" : "buff",
    };
  });
}

export function advanceTemporaryEffectsAfterBattle(runState, roundsPlayed = 1) {
  ensureRunState(runState);
  const completedRounds = Math.max(0, Math.floor(finite(roundsPlayed, 0)));
  for (const effect of runState.temporaryEffects) {
    if (effect.roundsRemaining !== undefined) effect.roundsRemaining = Math.max(0, effect.roundsRemaining - completedRounds);
    else effect.battlesRemaining = Math.max(0, effect.battlesRemaining - 1);
  }
  const expired = runState.temporaryEffects.filter((effect) => !hasTemporaryDuration(effect));
  runState.temporaryEffects = runState.temporaryEffects.filter(hasTemporaryDuration);
  return copy(expired);
}

export function createStatUpgradeChoices(runState, sourceId, random = Math.random, requiredSelections = 1) {
  ensureRunState(runState);
  if (!sourceId) throw new TypeError("sourceId is required to persist an offer");
  let offer = runState.statOffers[sourceId];
  if (!offer) {
    offer = { sourceId, choices: pickThree(random), requiredSelections: Math.max(1, Math.floor(finite(requiredSelections, 1))), selectedIds: [], status: "pending" };
    runState.statOffers[sourceId] = offer;
  }
  return copy(offer);
}

export function applyStatUpgrade(runState, sourceId, upgradeId) {
  ensureRunState(runState);
  const offer = runState.statOffers[sourceId];
  const upgrade = ATTRIBUTE_UPGRADES.find((entry) => entry.id === upgradeId);
  if (!offer || offer.status !== "pending" || !upgrade || !has(offer.choices, upgradeId)) return false;
  offer.selectedIds ??= offer.selectedId ? [offer.selectedId] : [];
  const requiredSelections = Math.max(1, Math.floor(finite(offer.requiredSelections, 1)));
  const actionKey = makeActionKey("stat", `${sourceId}:${upgradeId}`);
  if (offer.selectedIds.length >= requiredSelections || has(offer.selectedIds, upgradeId) || !actionAvailable(runState, actionKey)) return false;
  for (const [stat, value] of Object.entries(upgrade.effects)) {
    runState[stat] += value;
    if (["maxHp", "atk", "def", "spd"].includes(stat)) {
      runState.statPointChoices ??= { maxHp: 0, atk: 0, def: 0, spd: 0 };
      runState.statPointChoices[stat] = (runState.statPointChoices[stat] ?? 0) + 1;
    }
  }
  runState.currentHp = Math.max(0, Math.min(runState.maxHp, runState.currentHp));
  offer.selectedIds.push(upgradeId);
  offer.status = offer.selectedIds.length >= requiredSelections ? "applied" : "pending";
  if (requiredSelections === 1) offer.selectedId = upgradeId;
  recordAction(runState, actionKey);
  return copy(upgrade);
}

export function healRunCharacter(runState, amount, sourceId) {
  ensureRunState(runState);
  if (!sourceId || !actionAvailable(runState, makeActionKey("heal", sourceId))) return null;
  const healing = hasStoneMask(runState) ? 0 : Math.max(0, Math.floor(finite(amount)));
  const before = runState.currentHp;
  runState.currentHp = Math.min(getMaxHp(runState), before + healing);
  recordAction(runState, makeActionKey("heal", sourceId));
  return { requested: healing, restored: runState.currentHp - before, currentHp: runState.currentHp, maxHp: runState.maxHp };
}

export function learnActiveSkill(runState, skillId, sourceId) {
  ensureRunState(runState);
  const config = SKILL_DATA[skillId];
  if (!sourceId || !config || config.type !== "active" || !has(runState.activeSkillPool, skillId) || has(runState.learnedActiveSkills, skillId) || runState.learnedActiveSkills.length >= 2 || !actionAvailable(runState, makeActionKey("learn", sourceId))) return false;
  runState.learnedActiveSkills.push(skillId);
  runState.skillLevels[skillId] = 1;
  runState.skillHistory.push({ skillId, level: 1, sourceId, kind: "learn" });
  recordAction(runState, makeActionKey("learn", sourceId));
  return getSkillAtLevel(runState, skillId);
}

export function upgradeActiveSkill(runState, skillId, sourceId) {
  ensureRunState(runState);
  const config = SKILL_DATA[skillId];
  const level = runState.skillLevels[skillId] ?? 1;
  const cap = skillId === "journey-west" && runState.evolution?.phase !== 2 ? 10 : config?.maxLevel;
  if (!sourceId || !config || config.type !== "active" || !has(runState.learnedActiveSkills, skillId) || level >= cap || !actionAvailable(runState, makeActionKey(`skill:${skillId}`, sourceId))) return false;
  runState.skillLevels[skillId] = level + 1;
  if (skillId === "journey-west" && runState.evolution?.phase === 2)
    runState.atk += (config.levels[level + 1]?.attackBonus ?? 0) - (config.levels[level]?.attackBonus ?? 0);
  runState.skillHistory.push({ skillId, level: level + 1, sourceId, kind: "upgrade" });
  recordAction(runState, makeActionKey(`skill:${skillId}`, sourceId));
  return getSkillAtLevel(runState, skillId);
}

export function getCampfireOptions(runState) {
  ensureRunState(runState);
  const cannotHeal = runState.permanentEffects.some((effect) => effect.id === "stone_mask");
  const healFraction = CAMPFIRE_RULES.rest.healFraction;
  const eligible = getSkillTrainingChoices(runState).map((id) => ({
    skillId: id, name: SKILL_DATA[id].name, currentLevel: runState.skillLevels[id] ?? 0,
    nextLevel: (runState.skillLevels[id] ?? 0) + 1, currentEffect: getSkillAtLevel(runState, id),
    nextEffect: copy(SKILL_DATA[id].levels[(runState.skillLevels[id] ?? 0) + 1]),
  }));
  return [
    { id: CAMPFIRE_RULES.rest.id, name: CAMPFIRE_RULES.rest.name, enabled: true, healAmount: cannotHeal ? 0 : Math.floor(getMaxHp(runState) * healFraction), blockedBy: cannotHeal ? "stone_mask" : null },
    { id: CAMPFIRE_RULES.skillUpgrade.id, name: CAMPFIRE_RULES.skillUpgrade.name, enabled: eligible.length > 0, skills: eligible, reason: eligible.length ? null : "主动技能已全部学习并达到各自最高等级。" },
  ];
}

export function resolveCampfire(runState, sourceId, choiceId, skillId = null, settings = {}) {
  ensureRunState(runState);
  if (!sourceId || has(runState.completedCampfires, sourceId)) return false;
  const selectedSkills = Array.isArray(skillId) ? skillId : [skillId];
  const options = getCampfireOptions(runState);
  if (choiceId === "rest") {
    const coffeeCount = settings.skipCoffeeGrowth ? 0 : runState.permanentEffects.filter((effect) => effect.id === "drip_coffee").length;
    const coffeeMaxHpGain = coffeeCount * 150;
    if (options[0].blockedBy) {
      runState.maxHp += coffeeMaxHpGain;
      if (coffeeMaxHpGain) runState.permanentEffects.push({ id: "drip_coffee_growth", name: "挂耳咖啡·篝火成长",
        sourceId: `campfire:${sourceId}`, maxHp: coffeeMaxHpGain, sourceLabel: "篝火回血" });
      runState.completedCampfires.push(sourceId);
      return { choiceId, restored: 0, currentHp: runState.currentHp, maxHp: runState.maxHp, coffeeMaxHpGain, blockedBy: options[0].blockedBy };
    }
    const healing = healRunCharacter(runState, options[0].healAmount, `campfire:${sourceId}`);
    if (!healing) return false;
    runState.maxHp += coffeeMaxHpGain;
    if (coffeeMaxHpGain) runState.permanentEffects.push({ id: "drip_coffee_growth", name: "挂耳咖啡·篝火成长",
      sourceId: `campfire:${sourceId}`, maxHp: coffeeMaxHpGain, sourceLabel: "篝火回血" });
    runState.completedCampfires.push(sourceId);
    return { choiceId, ...healing, coffeeMaxHpGain, maxHp: runState.maxHp };
  }
  if (choiceId === "skill_upgrade" && selectedSkills[0] === "__skip_new_skill__" && canDeclineNewSkill(runState)) {
    runState.completedCampfires.push(sourceId);
    return { choiceId, skippedSkill: true };
  }
  if (choiceId !== "skill_upgrade" || !options[1].enabled ||
      !options[1].skills.some((entry) => entry.skillId === selectedSkills[0])) return false;
  const extraEligible = runState.extraPassiveSkillIds?.includes("daily-progress");
  if (extraEligible) {
    const preview = structuredClone(runState);
    applySkillTraining(preview, selectedSkills[0], `campfire:${sourceId}`);
    const nextChoices = getSkillTrainingChoices(preview);
    if (nextChoices.length && !nextChoices.includes(selectedSkills[1])) return false;
    if (!nextChoices.length && selectedSkills[1] != null) return false;
  } else if (selectedSkills.length > 1) return false;
  const skill = applySkillTraining(runState, selectedSkills[0], `campfire:${sourceId}`);
  if (!skill) return false;
  const extraSkill = extraEligible && selectedSkills[1]
    ? applySkillTraining(runState, selectedSkills[1], `campfire:${sourceId}:daily-progress`) : null;
  let capsuleRestored = 0;
  if (runState.permanentEffects.some((effect) => effect.id === "universal_capsule") &&
      !hasStoneMask(runState)) {
    const before = runState.currentHp;
    runState.currentHp = Math.min(runState.maxHp, before + Math.floor(runState.maxHp * .2) * (extraSkill ? 2 : 1));
    capsuleRestored = runState.currentHp - before;
  }
  runState.completedCampfires.push(sourceId);
  return { choiceId, skill, extraSkill, capsuleRestored, currentHp: runState.currentHp };
}

export function createBattleRewardOffer(runState, battleId, battleType = "normal", random = Math.random) {
  ensureRunState(runState);
  if (!battleId || battleType === "boss") return null;
  const existing = runState.rewardOffers[battleId];
  if (existing) return copy(existing);
  const statOffer = createStatUpgradeChoices(runState, `battle:${battleId}`, random, 2);
  const skillOptions = getSkillTrainingChoices(runState);
  const offer = {
    battleId, battleType, status: "pending", statChoices: statOffer.choices, requiredStatSelections: statOffer.requiredSelections,
    selectedStatIds: [],
    extraChoices: battleType === "elite" && skillOptions.length
      ? [ELITE_BONUS_REWARDS[0].id, ...(canDeclineNewSkill(runState) ? ["skip_skill"] : [])] : [],
    upgradeableSkills: skillOptions,
  };
  runState.rewardOffers[battleId] = offer;
  return copy(offer);
}

export function applyBattleStatReward(runState, battleId, statChoiceIds) {
  ensureRunState(runState);
  const offer = runState.rewardOffers[battleId];
  if (!offer || offer.status !== "pending") return false;
  const choices = Array.isArray(statChoiceIds) ? statChoiceIds : [statChoiceIds];
  const selected = offer.selectedStatIds ?? [];
  const required = Math.max(1, Math.floor(finite(offer.requiredStatSelections, 1)));
  if (choices.length !== required - selected.length || new Set(choices).size !== choices.length || choices.some((id) => !has(offer.statChoices, id) || has(selected, id))) return false;
  const statOffer = runState.statOffers[`battle:${battleId}`];
  if (!statOffer || choices.some((id) => !has(statOffer.choices, id) || has(statOffer.selectedIds, id))) return false;
  const applied = [];
  for (const choice of choices) {
    const stat = applyStatUpgrade(runState, `battle:${battleId}`, choice);
    if (!stat) return false;
    applied.push(stat);
  }
  offer.selectedStatIds = [...selected, ...choices];
  const complete = offer.selectedStatIds.length >= required;
  offer.status = complete ? (offer.battleType === "elite" && offer.extraChoices.length ? "awaiting_bonus" : "applied") : "pending";
  return { stat: applied, selectedStatIds: [...offer.selectedStatIds], status: offer.status };
}

export function applyBattleBonusReward(runState, battleId, extraChoiceId, skillId = null) {
  ensureRunState(runState);
  const offer = runState.rewardOffers[battleId];
  if (!offer || offer.battleType !== "elite" || offer.status !== "awaiting_bonus" || !has(offer.extraChoices, extraChoiceId)) return false;
  if (extraChoiceId === "skill_upgrade" && !has(offer.upgradeableSkills, skillId)) return false;
  if (extraChoiceId === "skip_skill" && !canDeclineNewSkill(runState)) return false;
  const bonus = extraChoiceId === "skip_skill" ? { skippedSkill: true } : applySkillTraining(runState, skillId, `elite:${battleId}`);
  if (!bonus) return false;
  offer.status = "applied";
  offer.extraChoiceId = extraChoiceId;
  offer.skillId = skillId;
  return { bonus, status: offer.status };
}

export function applyBattleReward(runState, battleId, statChoiceIds, extraChoiceId = null, skillId = null) {
  ensureRunState(runState);
  const offer = runState.rewardOffers[battleId];
  const choices = Array.isArray(statChoiceIds) ? statChoiceIds : [statChoiceIds];
  if (!offer || offer.status !== "pending") return false;
  if (offer.battleType === "elite") {
    if (!has(offer.extraChoices, extraChoiceId)) return false;
    if (extraChoiceId === "skill_upgrade" && !has(offer.upgradeableSkills, skillId)) return false;
  }
  const statResult = applyBattleStatReward(runState, battleId, choices);
  if (!statResult) return false;
  let bonusResult = null;
  if (offer.battleType === "elite") {
    const bonus = applyBattleBonusReward(runState, battleId, extraChoiceId, skillId);
    if (!bonus) return false;
    bonusResult = bonus.bonus;
  }
  return { stat: statResult.stat, bonus: bonusResult };
}

export function getSeaBeyondOfferDetails(record) {
  if (record?.eventId !== "sea_beyond" || !Array.isArray(record.data?.tiers)) return [];
  const maxHp = record.data.startingMaxHp;
  return record.data.tiers.map((tier, index) => ({
    index,
    hpLossPercent: Math.round(tier.hpLossFraction * 100),
    hpLoss: Math.floor(maxHp * tier.hpLossFraction),
    rewardStat: tier.rewardStat,
    rewardAmount: tier.rewardAmount,
  }));
}

export function createAdventureEventResult(runState, sourceId, eventId, random = Math.random, partyStates = [runState], stageId = 1) {
  ensureRunState(runState);
  if (!sourceId) throw new TypeError("sourceId is required");
  if (runState.eventResults[sourceId]) return copy(runState.eventResults[sourceId]);
  const config = ADVENTURE_EVENT_DATA[eventId];
  if (!config) throw new RangeError(`unknown adventure event: ${eventId}`);
  if (SINGLE_ENCOUNTER_EVENTS.has(eventId) && Object.values(runState.eventResults).some((record) => record.eventId === eventId)) return null;
  if (eventId === "gamble_2" && !getAvailableAdventureEventIds(runState, 1, partyStates, stageId).includes(eventId)) return null;
  if (["death_note_2", "fate_gate_2"].includes(eventId) &&
    !getAvailableAdventureEventIds(runState, 1, partyStates, stageId).includes(eventId)) return null;
  if (eventId === "scroll" && !partyStates.some((state) => getUnlearnedActiveSkills(state).length)) return null;
  if (eventId === "fall_rock" && (runState.fallRockCompleted || runState.fallRockCount >= config.stages.length)) return null;
  if (eventId === "sea_beyond" && Object.values(runState.eventResults).some((event) => event.eventId === "sea_beyond")) return null;
  if (["sea_beyond_2", "old_scroll_2", "anteiku_2", "giant_rock_2"].includes(eventId) &&
    !getAvailableAdventureEventIds(runState, 1, partyStates, stageId).includes(eventId)) return null;
  const record = { sourceId, eventId, name: config.name, description: config.description, image: config.image, effectText: config.effectText, status: config.containsBattle ? "pending_battle" : "pending", type: config.type, containsBattle: config.containsBattle, data: { stageId } };
  if (eventId === "gamble" || eventId === "gamble_2") record.data = { stageId, phase: "recipient", round: 1, successCount: 0, rounds: [] };
  if (eventId === "slot_machine") record.data = { stageId, phase: "entry", bet: 0, rolls: [] };
  if (eventId === "fall_rock") {
    const stage = runState.fallRockCount + 1;
    const rule = config.stages[stage - 1];
    record.description = rule.description ?? config.description;
    record.effectText = rule.effectText ?? config.effectText;
    record.data.stage = stage;
    if (rule.maxHpLossFraction) record.data.newMaxHp = Math.max(1, Math.floor(getMaxHp(runState) * (1 - rule.maxHpLossFraction)));
  }
  if (eventId === "sea_beyond") {
    const tierRules = [
      { hpLossFraction: 0.20, rewards: { atk: 30, def: 40, spd: 50 } },
      { hpLossFraction: 0.30, rewards: { atk: 50, def: 60, spd: 70 } },
      { hpLossFraction: 0.40, rewards: { atk: 70, def: 90, spd: 100 } },
    ];
    record.data.phase = "intro";
    record.data.selectedTiers = [];
    record.data.startingMaxHp = getMaxHp(runState);
    record.data.tiers = tierRules.map((tier) => {
      const stats = Object.keys(tier.rewards);
      const rewardStat = stats[rngIndex(stats.length, random)];
      return {
        hpLossFraction: tier.hpLossFraction,
        rewardStat,
        rewardAmount: tier.rewards[rewardStat],
      };
    });
  }
  if (eventId === "sea_beyond_2") record.data.previousRewards = copy(runState.eventSeries.sea.rewards);
  if (eventId === "fate_gate") record.data.experiment = ["long", "medium", "short"][rngIndex(3, random)];
  if (eventId === "fate_gate_2") record.data.phase = "choice";
  if (eventId === "scroll") {
    const choices = [...new Set(partyStates.flatMap((state) => getUnlearnedActiveSkills(state)))];
    record.type = "learn_skill";
    record.data.skillChoices = choices;
    record.data.scrollPhase = "intro";
  }
  runState.eventResults[sourceId] = record;
  return copy(record);
}

function nextBattleEffect(sourceId, statusId, name, stat, amount) {
  return { sourceId, statusId, name, stat, amount, battlesRemaining: 1 };
}

function applySharedEventEffect(runState, sourceId, result) {
  if (result.effect && !runState.temporaryEffects.some((effect) => effect.sourceId === sourceId))
    runState.temporaryEffects.push(copy(result.effect));
  if (result.healFraction) {
    if (hasStoneMask(runState)) {
      result.restored = 0;
      result.healBlockedBy = "stone_mask";
    } else {
      const restored = Math.min(runState.maxHp - runState.currentHp, Math.floor(runState.maxHp * result.healFraction));
      runState.currentHp += restored;
      result.restored = restored;
    }
    result.currentHp = runState.currentHp;
  }
  if (result.maxHpGainFraction) {
    const gain = Math.floor(runState.maxHp * result.maxHpGainFraction);
    runState.maxHp += gain;
    result.maxHpGain = gain;
    result.maxHp = runState.maxHp;
  }
  if (result.gains) for (const gain of result.gains) runState[gain.stat] += gain.amount;
}

const FATE_EXPERIMENTS = Object.freeze({ long: { battles: 5, multiplier: .8 },
  medium: { battles: 3, multiplier: .9 }, short: { battles: 1, multiplier: .95 } });

function startFateExperiment(runState, partyStates, sourceId, type) {
  const rule = FATE_EXPERIMENTS[type];
  if (!rule || runState.fateExperiment?.battlesRemaining > 0) return false;
  for (const member of new Set(partyStates)) {
    ensureRunState(member);
    member.temporaryEffects = member.temporaryEffects.filter((effect) => effect.statusId !== "fate_banana");
    member.temporaryEffects.push({ sourceId, statusId: "fate_banana", name: "绿色果冻香蕉",
      effectKind: "attack_multiplier", multiplier: rule.multiplier, battlesRemaining: rule.battles });
  }
  runState.fateExperiment = { sourceId, type, battlesRemaining: rule.battles, rewardClaimed: false };
  return { type, battlesRemaining: rule.battles, atkMultiplier: rule.multiplier };
}

export function resolveAdventureEvent(runState, sourceId, choiceId = null, random = Math.random, recipientState = runState,
  partyStates = [runState, recipientState]) {
  ensureRunState(runState);
  const record = runState.eventResults[sourceId];
  if (!record || record.status !== "pending" || record.containsBattle) return false;
  let result;
  let keepPending = false;
  const series = runState.eventSeries;
  const stageId = record.data.stageId ?? 1;
  if (record.eventId === "found_money") {
    if (!["money_take", "money_leave"].includes(choiceId)) return false;
    result = { essenceGain: choiceId === "money_take" ? 5 : 0, skipped: choiceId === "money_leave" };
    record.data.choiceId = choiceId;
    if (choiceId === "money_leave") series.foundMoneyTreasury = { pending: true, forced: false };
  } else if (record.eventId === "devil_bargain") {
    if (!["devil_trade", "devil_leave"].includes(choiceId)) return false;
    const requestedHpLoss = choiceId === "devil_trade" ? Math.floor(runState.maxHp * .5) : 0;
    const hpLoss = Math.min(requestedHpLoss, Math.max(0, runState.currentHp - 1));
    runState.currentHp -= hpLoss;
    result = { essenceGain: choiceId === "devil_trade" ? 5 : 1, hpLoss,
      requestedHpLoss, currentHp: runState.currentHp, maxHp: runState.maxHp };
    record.data.choiceId = choiceId;
  } else if (record.type === "gamble") {
    const data = record.data;
    if (data.phase === "recipient") {
      if (choiceId !== `gamble_recipient|${recipientState.characterId}`) return false;
      data.recipientId = recipientState.characterId;
      data.phase = "choice";
      keepPending = true;
      result = { continued: true };
    } else if (recipientState.characterId !== data.recipientId) return false;
    else if (data.phase === "choice" && choiceId === "gamble_quit") {
      result = { gambleFinished: true, quit: true, rounds: copy(data.rounds), successCount: data.successCount, recipientId: data.recipientId };
    } else if (data.phase === "choice" && choiceId === "gamble_play") {
      const types = getUpgradeableSkills(recipientState).length ? ["skill", "atk", "def"] : ["atk", "def"];
      data.pendingGamble = { round: data.round, type: types[rngIndex(types.length, random)],
        success: random() < (data.round === 1 ? .6 : .5) };
      data.phase = "coin";
      keepPending = true;
      result = { coinPending: true, ...copy(data.pendingGamble) };
    } else if (data.phase === "coin" && choiceId === "gamble_settle" && data.pendingGamble) {
      const firstGamble = record.eventId === "gamble_2" && data.round === 3 && !data.pendingGamble.success
        ? Object.values(runState.eventResults).find((entry) => entry.eventId === "gamble" && entry.status === "completed") : null;
      const firstRecipient = firstGamble && partyStates.find((member) => member.characterId === firstGamble.data.recipientId);
      if (firstGamble && !firstRecipient) return false;
      const gamble = data.pendingGamble;
      let change;
      if (gamble.type === "skill") {
        if (gamble.success) {
          const skills = getUpgradeableSkills(recipientState);
          if (!skills.length) return false;
          const skillId = skills[rngIndex(skills.length, random)];
          const previousLevel = recipientState.skillLevels[skillId] ?? 1;
          const previousAtk = recipientState.atk;
          const skill = upgradeActiveSkill(recipientState, skillId, `${sourceId}:round:${data.round}`);
          if (!skill) return false;
          change = { skillId: skill.id, skillName: skill.name, level: skill.level,
            previousLevel, attackGain: recipientState.atk - previousAtk };
        } else {
          const loss = Math.min(Math.floor(recipientState.maxHp * .4), Math.max(0, recipientState.currentHp - 1));
          recipientState.currentHp -= loss;
          change = { hpLoss: loss, currentHp: recipientState.currentHp, maxHp: recipientState.maxHp };
        }
      } else {
        const amount = 20;
        const stat = gamble.type === "atk" ? (gamble.success ? "atk" : "def") : (gamble.success ? "def" : "atk");
        const delta = gamble.success ? amount : -amount;
        const before = recipientState[stat];
        recipientState[stat] = Math.max(0, recipientState[stat] + delta);
        change = { stat, amount: recipientState[stat] - before, value: recipientState[stat] };
      }
      const settled = { ...gamble, change };
      data.rounds.push(settled);
      if (gamble.success) data.successCount += 1;
      if (data.round === 3 && !gamble.success) {
        const revoked = [];
        for (const previous of [...data.rounds.slice(0, 2)].reverse()) {
          const gain = revokeGambleWin(recipientState, sourceId, previous);
          if (gain) revoked.push(gain);
        }
        settled.revoked = revoked.reverse();
        if (firstGamble) settled.revoked.push(...revokeFirstGambleGains(firstGamble, firstRecipient, sourceId));
      }
      data.pendingGamble = null;
      if (data.round === 3) {
        const pairPool = [[GIANT_SPINAL_FLUID.id, "odm_gear"], ["sukuna_finger", "magic_conch"], [GUN_DEVIL_FRAGMENT.id, "magic_conch"]];
        const treasureIds = data.successCount >= 2 ? pairPool[rngIndex(pairPool.length, random)] : [];
        const treasures = treasureIds.map((id) => grantGambleTreasure(recipientState, `${sourceId}:${id}`, id, stageId));
        result = { gambleFinished: true, settled, rounds: copy(data.rounds), successCount: data.successCount,
          recipientId: data.recipientId, treasures: treasures.filter(Boolean).map((effect) => ({ id: effect.id, name: effect.name, description: effect.description })) };
      } else {
        data.phase = "result";
        keepPending = true;
        result = { gambleResult: true, settled, round: data.round, successCount: data.successCount, recipientId: data.recipientId };
      }
    } else if (data.phase === "result" && choiceId === "gamble_next") {
      data.round += 1;
      data.phase = "choice";
      keepPending = true;
      result = { continued: true };
    } else return false;
  } else if (record.eventId === "kings_treasury") {
    if (!["treasury_leave", "treasury_steal", "treasury_advance"].includes(choiceId)) return false;
    record.data.choiceId = choiceId;
    if (choiceId === "treasury_leave") result = { skipped: true };
    else if (choiceId === "treasury_steal" && random() < .8) {
      createTreasureOffer(runState, sourceId, "small", random);
      record.status = "awaiting_treasure";
      keepPending = true;
      result = { treasureOffer: "small" };
    } else {
      record.containsBattle = true;
      record.data.battleType = "normal";
      record.status = "pending_battle";
      keepPending = true;
      result = { pendingBattle: true, encounter: "吉尔伽美什" };
    }
  } else if (record.eventId === "giant_encirclement") {
    if (choiceId !== "giant_escape" && choiceId !== "giant_heart") return false;
    record.data.choiceId = choiceId;
    if (choiceId === "giant_escape" && random() < 0.7) {
      runState.spd = Math.max(0, runState.spd - 10);
      result = { escape: "success", spdLoss: 10, currentSpd: runState.spd };
    } else {
      record.containsBattle = true;
      record.data.battleType = "normal";
      record.status = "pending_battle";
      keepPending = true;
      result = { escape: choiceId === "giant_escape" ? "failed" : null, pendingBattle: true };
    }
  } else if (record.type === "learn_skill") {
    if (choiceId === "scroll_leave") result = { skipped: true };
    else { if (!has(record.data.skillChoices, choiceId) || !getUnlearnedActiveSkills(recipientState).includes(choiceId)) return false; result = learnActiveSkill(recipientState, choiceId, "event:" + sourceId); }
    series.scroll ??= {};
    if (choiceId === "scroll_leave") series.scroll.blockedStageId = stageId;
    else { series.scroll.chapter1Completed = true; series.scroll.lastChoice = choiceId; }
  } else if (record.eventId === "sea_beyond") {
    if (record.data.phase === "intro") {
      if (choiceId === "sea_pass") {
        result = { skipped: true };
        record.status = "completed";
        series.sea = { chapter1Completed: true, permanentExcluded: true, lastChoice: choiceId };
      } else if (choiceId === "sea_begin") {
        record.data.phase = stageId >= 2 && !record.data.recipientId ? "recipient" : "choices";
        if (record.data.phase === "choices") record.data.selectedTiers.push(0);
        keepPending = true;
        result = { continued: true, choicesMade: record.data.selectedTiers.length };
      } else return false;
    } else if (record.data.phase === "recipient") {
      if (choiceId !== `sea_recipient|${recipientState.characterId}` || record.data.recipientId) return false;
      record.data.recipientId = recipientState.characterId;
      record.data.startingMaxHp = recipientState.maxHp;
      record.data.selectedTiers.push(0);
      record.data.phase = "choices";
      keepPending = true;
      result = { continued: true, choicesMade: 1, recipientId: recipientState.characterId };
    } else if (record.data.phase === "choices") {
      if (choiceId === "sea_sacrifice") {
        const nextTier = record.data.selectedTiers.length;
        if (nextTier >= record.data.tiers.length) return false;
        record.data.selectedTiers.push(nextTier);
        if (record.data.selectedTiers.length < record.data.tiers.length) {
          keepPending = true;
          result = { continued: true, choicesMade: record.data.selectedTiers.length };
        }
      } else if (choiceId !== "sea_finish") return false;

      if (!result) {
        const selectedTiers = record.data.selectedTiers.map(index => record.data.tiers[index]);
        if (!selectedTiers.length) result = { skipped: true };
        else {
          const hpLossPercent = selectedTiers.reduce((total, tier) => total + tier.hpLossFraction * 100, 0);
          const hpLoss = selectedTiers.reduce((total, tier) => total + Math.floor(record.data.startingMaxHp * tier.hpLossFraction), 0);
          const gains = [];
          for (const tier of selectedTiers) {
            recipientState[tier.rewardStat] += tier.rewardAmount;
            gains.push({ stat: tier.rewardStat, amount: tier.rewardAmount });
          }
          recipientState.maxHp = Math.max(1, record.data.startingMaxHp - hpLoss);
          recipientState.currentHp = Math.min(recipientState.currentHp, recipientState.maxHp);
          result = { hpLoss, hpLossPercent, maxHp: recipientState.maxHp, currentHp: recipientState.currentHp,
            gains, choicesUsed: selectedTiers.length, recipientId: recipientState.characterId };
          series.sea = { chapter1Completed: true, lastChoice: "sea_begin", rewards: copy(gains), recipientId: recipientState.characterId };
        }
        if (!selectedTiers.length) series.sea = { chapter1Completed: true, permanentExcluded: true, lastChoice: "sea_finish" };
        record.status = "completed";
      }
    } else return false;
  } else if (record.eventId === "sea_beyond_2") {
    if (choiceId === "sea_stay") {
      const recipientId = series.sea.recipientId ?? runState.characterId;
      if (recipientState.characterId !== recipientId) return false;
      result = { gains: record.data.previousRewards.map(({ stat, amount }) => ({ stat, amount })), recipientId };
      applySharedEventEffect(recipientState, sourceId, result);
    } else if (choiceId === "sea_home") result = { maxHpGainFraction: .10 };
    else return false;
    if (choiceId === "sea_home") applySharedEventEffect(runState, sourceId, result);
    const fluid = grantEventTreasure(recipientState, `${sourceId}:fluid`, GIANT_SPINAL_FLUID.id, stageId, "海的那边（2）");
    result.treasure = fluid?.name;
    result.essenceGain = choiceId === "sea_stay" ? 5 : 10;
    series.sea.chapter2Completed = true;
    series.sea.lastChoice = choiceId;
  } else if (record.eventId === "old_scroll_2") {
    if (choiceId === "scroll_mountain") {
      const members = [runState, ...partyStates];
      const owned = members.some((member) => member.permanentEffects?.some((effect) => effect.id === "moonlight_box"));
      if (owned) return false;
      const treasure = grantEventTreasure(runState, sourceId, "moonlight_box", stageId, "老头的卷轴");
      if (!treasure) return false;
      result = { treasureId: treasure.id, treasure: treasure.name, recipientId: runState.characterId };
    } else if (choiceId === "scroll_not_yet") result = { skipped: true, essenceGain: 15 };
    else return false;
    series.scroll.chapter2Completed = true;
    series.scroll.lastChoice = choiceId;
  } else if (record.eventId === "anteiku_3") {
    if (choiceId === "anteiku_arima") {
      record.containsBattle = true;
      record.data.battleType = "normal";
      record.status = "pending_battle";
      keepPending = true;
      result = { pendingBattle: true, encounter: "有马贵将" };
    } else if (choiceId === "anteiku_weapon") {
      applyAnteikuWeaponPenalty(runState, sourceId);
      result = { weaponPenalty: true, maxHpFraction: .30, attackFraction: .30 };
    } else return false;
    series.anteiku ??= {};
    if (choiceId === "anteiku_weapon") series.anteiku.chapter3Completed = true;
    series.anteiku.lastChoice = choiceId;
  } else if (record.eventId === "coffee_shop" || record.eventId === "anteiku_2") {
    const sequel = record.eventId === "anteiku_2";
    series.anteiku ??= {};
    if (choiceId === (sequel ? "anteiku_leave" : "coffee_leave")) {
      result = { healFraction: sequel ? .30 : .15,
        effect: nextBattleEffect(sourceId, record.eventId, "安定区防御", "def", 30) };
      applySharedEventEffect(runState, sourceId, result);
    } else if (!sequel && choiceId === "coffee_help") {
      result = { effect: nextBattleEffect(sourceId, "coffee_help", "安定区帮忙", "spd", -20) };
      applySharedEventEffect(runState, sourceId, result);
    } else if (sequel && choiceId === "anteiku_fight") {
      record.containsBattle = true;
      record.data.battleType = "normal";
      record.status = "pending_battle";
      keepPending = true;
      result = { pendingBattle: true, encounter: "铃屋什造" };
    } else return false;
    if (sequel) series.anteiku.chapter2Completed = true;
    else { series.anteiku.chapter1Completed = true; series.anteiku.chapter2Unlocked = choiceId === "coffee_help"; }
    series.anteiku.lastChoice = choiceId;
  } else if (record.eventId === "big_rock" || record.eventId === "giant_rock_2") {
    const sequel = record.eventId === "giant_rock_2";
    series.rock ??= {};
    if (choiceId === (sequel ? "rock_avoid_again" : "rock_bypass")) result = { skipped: true };
    else if (!sequel && choiceId === "rock_move") {
      result = { effect: nextBattleEffect(sourceId, "big_rock", "巨石减益", "spd", -20) };
      applySharedEventEffect(runState, sourceId, result);
    } else if (sequel && choiceId === "rock_fight") {
      record.containsBattle = true;
      record.data.battleType = "normal";
      record.status = "pending_battle";
      keepPending = true;
      result = { pendingBattle: true, encounter: "六耳猕猴" };
    } else return false;
    if (sequel) series.rock.chapter2Completed = true;
    else { series.rock.chapter1Completed = true; series.rock.chapter2Unlocked = choiceId === "rock_move"; }
    series.rock.lastChoice = choiceId;
  } else if (record.eventId === "death_note" || record.eventId === "death_note_2") {
    const sequel = record.eventId === "death_note_2";
    series.deathNote ??= {};
    if (choiceId === "death_light") {
      const battles = sequel ? 3 : 5;
      runState.essenceBlockedBattles = battles;
      series.deathNote.curse = { stageId, eliteHpMultiplier: sequel ? .75 : .8, bossHpMultiplier: sequel ? .85 : .9 };
      result = { essenceBlockedBattles: battles, ...series.deathNote.curse };
    } else if (!sequel && choiceId === "death_temptation") {
      series.deathNote.sequelUnlocked = true;
      result = { sequelUnlocked: true };
    } else if (sequel && choiceId === "death_read") {
      const before = runState.maxHp;
      runState.maxHp = Math.max(1, Math.floor(before * .75));
      const maxHpLoss = before - runState.maxHp;
      runState.currentHp = Math.min(runState.currentHp, runState.maxHp);
      const ids = Object.values(TREASURE_DATA).filter((item) => item.grade === "legendary" && item.rewardPool !== false).map((item) => item.id);
      const treasureId = ids[rngIndex(ids.length, random)];
      const treasure = grantEventTreasure(runState, `${sourceId}:legendary`, treasureId, stageId, "死亡笔记奇遇");
      if (!treasure) return false;
      result = { maxHpLoss, treasureId, currentHp: runState.currentHp };
    } else if (sequel && choiceId === "death_nothing") {
      const before = runState.currentHp;
      if (!hasStoneMask(runState))
        runState.currentHp = Math.min(runState.maxHp, before + Math.floor(runState.maxHp * .44));
      result = { restored: runState.currentHp - before, currentHp: runState.currentHp, maxHp: runState.maxHp };
    } else return false;
    series.deathNote.chapter1Completed = true;
    if (sequel) series.deathNote.chapter2Completed = true;
    record.data.choiceId = choiceId;
  } else if (record.eventId === "fate_gate" || record.eventId === "fate_gate_2") {
    const sequel = record.eventId === "fate_gate_2";
    series.fateGate ??= {};
    if (!sequel && choiceId === "fate_experiment") {
      result = startFateExperiment(runState, partyStates, sourceId, record.data.experiment);
      if (!result) return false;
      series.fateGate.shownResult = record.data.experiment;
    } else if (!sequel && choiceId === "fate_continue") {
      series.fateGate.sequelUnlocked = true;
      series.fateGate.shownResult = record.data.experiment;
      result = { sequelUnlocked: true, shownResult: record.data.experiment };
    } else if (sequel && record.data.phase === "choice" && choiceId === "fate_choose") {
      record.data.phase = "select";
      keepPending = true;
      result = { continued: true };
    } else if (sequel && record.data.phase === "select" && choiceId?.startsWith("fate_experiment|")) {
      const type = choiceId.split("|")[1];
      if (type === series.fateGate.shownResult) return false;
      result = startFateExperiment(runState, partyStates, sourceId, type);
      if (!result) return false;
    } else if (sequel && choiceId === "fate_vip") {
      result = { vipTicket: true, multiplier: .6 };
    } else return false;
    series.fateGate.chapter1Completed = true;
    if (sequel && !keepPending) series.fateGate.chapter2Completed = true;
    record.data.choiceId = choiceId;
  } else if (record.eventId === "fall_rock") {
    if (record.data.stage !== runState.fallRockCount + 1) return false;
    const rule = ADVENTURE_EVENT_DATA.fall_rock.stages[record.data.stage - 1];
    if (rule.maxHpLossFraction) {
      runState.maxHp = Math.max(1, Math.floor(getMaxHp(runState) * (1 - rule.maxHpLossFraction)));
      runState.currentHp = Math.min(runState.currentHp, runState.maxHp);
    }
    const attackGain = rule.attackGainFraction ? Math.floor(runState.atk * rule.attackGainFraction) : 0;
    runState.atk += attackGain;
    const previousCritRate = runState.critRate;
    if (rule.critRateGain) runState.critRate = Math.min(COMBAT_RULES.maxCritChance, runState.critRate + rule.critRateGain);
    runState.fallRockCount += 1;
    runState.fallRockCompleted = runState.fallRockCount >= ADVENTURE_EVENT_DATA.fall_rock.stages.length;
    result = { stage: record.data.stage, maxHp: runState.maxHp, currentHp: runState.currentHp,
      attackGain, atk: runState.atk, critRateGain: runState.critRate - previousCritRate, critRate: runState.critRate };
  } else return false;
  if (!result) return false;
  if (record.eventId === "fall_rock") result.essenceGain = [2, 5, 10][record.data.stage - 1];
  if (record.eventId === "big_rock" || record.eventId === "giant_rock_2")
    result.essenceGain = ["rock_move", "rock_fight"].includes(choiceId) ? 5 : 2;
  if (record.eventId === "scroll") result.essenceGain = choiceId === "scroll_leave" ? 5 : 3;
  if (record.eventId === "sea_beyond") {
    if (["sea_pass", "sea_finish"].includes(choiceId)) result.essenceGain = 2;
    else if ((choiceId === "sea_begin" && record.data.phase === "choices") ||
      choiceId?.startsWith("sea_recipient|") || choiceId === "sea_sacrifice") result.essenceGain = 5;
  }
  if (["sea_beyond_2", "old_scroll_2", "coffee_shop", "anteiku_2", "anteiku_3", "big_rock", "giant_rock_2"].includes(record.eventId))
    record.data.choiceId = choiceId;
  if (!keepPending) record.status = "completed";
  record.result = result;
  return copy(record);
}

// Apply only the event's shared stage-two outcome to one additional party member.
// The event itself is still rolled and completed once on the main run state.
export function applyAdventurePartyOutcome(member, record) {
  ensureRunState(member);
  if (!record || record.status !== "completed" || !record.result || record.result.skipped) return false;
  const key = makeActionKey("party-event", record.sourceId);
  if (!actionAvailable(member, key)) return false;
  if (record.eventId === "anteiku_3" && record.data.choiceId === "anteiku_weapon") {
    if (!applyAnteikuWeaponPenalty(member, record.sourceId)) return false;
    recordAction(member, key);
    return true;
  }
  if (["coffee_shop", "big_rock", "anteiku_2", "giant_rock_2", "sea_beyond_2"].includes(record.eventId)) {
    if (record.eventId === "sea_beyond_2" && record.data.choiceId === "sea_stay") return false;
    if (!record.result.effect && !record.result.healFraction && !record.result.maxHpGainFraction && !record.result.gains?.length) return false;
    applySharedEventEffect(member, record.sourceId, { ...record.result, gains: copy(record.result.gains) });
  } else if (record.eventId === "fall_rock") {
    const rule = ADVENTURE_EVENT_DATA.fall_rock.stages[record.data.stage - 1];
    if (rule.attackGainFraction) member.atk += Math.floor(member.atk * rule.attackGainFraction);
    if (rule.critRateGain) member.critRate = Math.min(COMBAT_RULES.maxCritChance, member.critRate + rule.critRateGain);
    if (!rule.attackGainFraction && !rule.critRateGain) return false;
  } else if (record.eventId === "sea_beyond") {
    return false;
  } else return false;
  recordAction(member, key);
  return true;
}

function applyAnteikuWeaponPenalty(member, sourceId) {
  ensureRunState(member);
  if (!recordAction(member, makeActionKey("anteiku-weapon", sourceId))) return false;
  const lostMaxHp = member.maxHp - Math.max(1, Math.floor(member.maxHp * .7));
  const lostAtk = member.atk - Math.max(0, Math.floor(member.atk * .7));
  member.maxHp -= lostMaxHp;
  member.currentHp = Math.min(member.currentHp, member.maxHp);
  member.atk -= lostAtk;
  member.permanentEffects.push({ id: "anteiku_weapon", name: "一部分被做成武器", sourceId,
    description: `本局最大 HP -${lostMaxHp}、ATK -${lostAtk}。` });
  return true;
}

export function grantGiantSpinalFluid(member, sourceId, stageId = 1) {
  ensureRunState(member);
  const key = makeActionKey("giant-spinal-fluid", sourceId);
  if (!recordAction(member, key)) return false;
  const effect = { ...previewGrowingDrop(member, GIANT_SPINAL_FLUID.id, stageId), sourceId, sourceLabel: "巨人脊髓液奖励" };
  const hpBefore = member.currentHp;
  member.atk += effect.atk;
  member.def += effect.def;
  member.maxHp += effect.maxHp;
  member.currentHp = hasStoneMask(member) ? hpBefore : Math.min(member.maxHp, hpBefore + effect.maxHp);
  effect.restoredHp = member.currentHp - hpBefore;
  member.permanentEffects.push(effect);
  return effect;
}

export function grantEliteSukunaFinger(member, sourceId, stageId = 1) {
  ensureRunState(member);
  const treasure = TREASURE_DATA.sukuna_finger;
  if (!recordAction(member, makeActionKey("elite-treasure", sourceId))) return false;
  const effect = { ...previewGrowingDrop(member, treasure.id, stageId), sourceId };
  member.atk += effect.atk;
  member.maxHp = Math.max(1, member.maxHp + effect.maxHp);
  member.currentHp = Math.min(member.currentHp, member.maxHp);
  member.permanentEffects.push(effect);
  return effect;
}

export function grantGunDevilFragment(member, sourceId, stageId = 1) {
  ensureRunState(member);
  if (!recordAction(member, makeActionKey("elite-treasure", sourceId))) return false;
  const effect = { ...previewGrowingDrop(member, GUN_DEVIL_FRAGMENT.id, stageId), sourceId, sourceLabel: "恶魔精英战斗奖励" };
  const hpBefore = member.currentHp;
  member.maxHp += effect.maxHp;
  member.currentHp = hasStoneMask(member) ? hpBefore : Math.min(member.maxHp, hpBefore + effect.maxHp);
  effect.restoredHp = member.currentHp - hpBefore;
  member.permanentEffects.push(effect);
  return effect;
}

export function previewGrowingDrop(member, dropId, stageId = 1) {
  ensureRunState(member);
  const base = dropId === GIANT_SPINAL_FLUID.id ? GIANT_SPINAL_FLUID
    : dropId === GUN_DEVIL_FRAGMENT.id ? GUN_DEVIL_FRAGMENT
      : dropId === TREASURE_DATA.sukuna_finger.id ? TREASURE_DATA.sukuna_finger : null;
  if (!base) return null;
  if (!Number.isInteger(stageId) || stageId < 1) throw new RangeError(`Invalid treasure stage: ${stageId}`);
  const acquisitionCount = member.permanentEffects.filter((effect) => effect.id === dropId).length + 1;
  // Each stage and repeat adds exactly one fifth of the base value.
  // Integer arithmetic avoids truncating 359.999... to 359.
  const multiplierFifths = 5 + Math.min(5, (stageId - 1) + (acquisitionCount - 1));
  const gain = (value) => Math.floor(value * multiplierFifths / 5);
  const maxHp = base.maxHp > 0 ? gain(base.maxHp) : base.maxHp;
  const atk = base.atk > 0 ? gain(base.atk) : base.atk ?? 0;
  const def = base.def > 0 ? gain(base.def) : base.def ?? 0;
  const description = dropId === TREASURE_DATA.sukuna_finger.id
    ? `第 ${stageId} 关第 ${acquisitionCount} 次获得：ATK +${atk}，最大 HP ${maxHp}。`
    : `第 ${stageId} 关第 ${acquisitionCount} 次获得：${def ? `DEF +${def}，` : ""}最大 HP +${maxHp}，立即恢复等量 HP（不超过最大 HP）。`;
  return { ...base, stageId, acquisitionCount, maxHp, atk, def, description };
}

export function grantAdventureSpecialReward(member, sourceId, rewardId) {
  ensureRunState(member);
  if (!["drip_coffee", "six_ear_true_form"].includes(rewardId) ||
    !recordAction(member, makeActionKey(`special:${rewardId}`, sourceId))) return false;
  const reward = rewardId === "drip_coffee"
    ? TREASURE_DATA.drip_coffee
    : { id: rewardId, name: "六耳真身", image: "assets/events/six_ear_true_form.png", description: "本局普通攻击和主动技能攻击无法被敌人闪避；技能闪避率额外 +5 个百分点。", skillDodgeRateBonus: .05 };
  const effect = { ...reward, sourceId };
  member.permanentEffects.push(effect);
  return effect;
}

export function grantQuinque(member, sourceId, rewardId) {
  ensureRunState(member);
  if (!["quinque_guard", "quinque_crit"].includes(rewardId) ||
    !recordAction(member, makeActionKey("quinque", sourceId))) return false;
  const effect = { ...TREASURE_DATA[rewardId], sourceId };
  member.permanentEffects.push(effect);
  return effect;
}

export function startAdventureBattle(runState, sourceId) {
  ensureRunState(runState);
  const record = runState.eventResults[sourceId];
  if (!record || record.status !== "pending_battle" || !record.containsBattle) return false;
  record.status = "in_battle";
  return { battleType: record.data.battleType, sourceId };
}

export function completeAdventureBattle(runState, sourceId, outcome, random = Math.random, options = {}) {
  ensureRunState(runState);
  const record = runState.eventResults[sourceId];
  if (!record || record.status !== "in_battle") return false;
  if (outcome !== "victory") {
    record.status = "failed";
    return { status: record.status, reward: null };
  }
  if (record.eventId === "giant_encirclement" && record.data.choiceId === "giant_heart" && !options.deferSpinalFluid) {
    record.data.spinalFluidGranted = Boolean(grantGiantSpinalFluid(runState, sourceId, record.data.stageId ?? 1));
  }
  if (record.eventId === "kings_treasury") {
    createTreasureOffer(runState, sourceId, record.data.choiceId === "treasury_advance" ? "royal" : "small", random);
  }
  if (record.eventId === "anteiku_2" && record.data.choiceId === "anteiku_fight") record.data.specialRewardId = "drip_coffee";
  if (record.eventId === "anteiku_3" && record.data.choiceId === "anteiku_arima") {
    record.data.quinquePending = true;
    runState.eventSeries.anteiku ??= {};
    runState.eventSeries.anteiku.chapter3Completed = true;
  }
  if (record.eventId === "giant_rock_2" && record.data.choiceId === "rock_fight") record.data.specialRewardId = "six_ear_true_form";
  const battleId = `event:${sourceId}`;
  const reward = createBattleRewardOffer(runState, battleId, record.data.battleType, random);
  record.status = "awaiting_reward";
  record.data.rewardBattleId = battleId;
  return { status: record.status, reward, spinalFluidGranted: Boolean(record.data.spinalFluidGranted) };
}

export function applyAdventureBattleReward(runState, sourceId, statChoiceId, extraChoiceId = null, skillId = null) {
  ensureRunState(runState);
  const record = runState.eventResults[sourceId];
  if (!record || record.status !== "awaiting_reward") return false;
  const reward = applyBattleReward(runState, record.data.rewardBattleId, statChoiceId, extraChoiceId, skillId);
  if (!reward) return false;
  record.status = "completed";
  record.result = reward;
  return copy(record);
}

export function applyAdventureBattleStatReward(runState, sourceId, statChoiceId) {
  ensureRunState(runState);
  const record = runState.eventResults[sourceId];
  if (!record || record.status !== "awaiting_reward") return false;
  const reward = applyBattleStatReward(runState, record.data.rewardBattleId, statChoiceId);
  if (!reward) return false;
  record.result = { stat: reward.stat, selectedStatIds: reward.selectedStatIds };
  if (reward.status === "applied") record.status = "completed";
  else if (reward.status === "awaiting_bonus") record.status = "awaiting_bonus";
  return copy(record);
}

export function applyAdventureBattleBonusReward(runState, sourceId, extraChoiceId, skillId = null) {
  ensureRunState(runState);
  const record = runState.eventResults[sourceId];
  if (!record || record.status !== "awaiting_bonus") return false;
  const reward = applyBattleBonusReward(runState, record.data.rewardBattleId, extraChoiceId, skillId);
  if (!reward) return false;
  record.status = "completed";
  record.result = { ...record.result, bonus: reward.bonus };
  return copy(record);
}

export function evaluatePassive(runState, triggerType, context = {}) {
  ensureRunState(runState);
  const skill = SKILL_DATA[runState.passiveSkillId];
  if (!skill?.passive || skill.triggerType !== triggerType || !context.battleId) return null;
  const level = skill.levels[runState.passiveLevel ?? 1] ?? skill.levels[1] ?? {};
  const key = `${context.battleId}:${skill.id}:${triggerType}`;
  if (level.oncePerBattle && runState.passiveUses[key] >= (level.immuneHits ?? 1)) return null;
  if (triggerType === "before_attack" && skill.id === "jinchuriki" && !(Math.max(0, finite(context.currentHp, getMaxHp(runState))) < Math.max(1, finite(context.maxHp, getMaxHp(runState))) * (level.currentHpRatioBelow ?? 0.5))) return null;
  runState.passiveUses[key] = (runState.passiveUses[key] ?? 0) + 1;
  const effect = { skillId: skill.id, ...copy(level) };
  if (triggerType === "before_damage" && Number.isFinite(context.damage)) {
    effect.originalDamage = Math.max(0, Math.floor(context.damage));
    effect.finalDamage = effect.damageImmune
      ? 0
      : Math.max(0, Math.floor(effect.originalDamage * (1 - (effect.damageReduction ?? 0))));
  }
  if (triggerType === "before_attack" && skill.id === "jinchuriki") {
    const maxHp = Math.max(1, finite(context.maxHp, 1));
    const currentHp = Math.max(0, finite(context.currentHp, maxHp));
    if (!(currentHp < maxHp * (level.currentHpRatioBelow ?? 0.5))) return null;
    return { skillId: skill.id, skillName: skill.name, currentHp, maxHp, attackBonus: level.attackBonus ?? 0.25, rounding: level.rounding ?? "floor" };
  }
  if (triggerType === "before_attack" && Number.isFinite(context.damage)) {
    effect.originalDamage = Math.max(0, Math.floor(context.damage));
    effect.finalDamage = Math.floor(effect.originalDamage * (1 + (effect.damageBonus ?? 0)));
  }
  return effect;
}

// Evaluated once when a battle copy is initialized. The caller applies returned
// bonuses to that copy only; run/base character stats are never mutated.
export function evaluateBattleStartPassive(runState, context = {}) {
  ensureRunState(runState);
  const { battleId } = context;
  if (!battleId || runState.battleStartPassiveChecks[battleId]) return null;
  runState.battleStartPassiveChecks[battleId] = true;
  const skill = SKILL_DATA[runState.passiveSkillId];
  if (!skill?.passive || skill.triggerType !== "battle_start") return null;
  const effect = copy(skill.levels[1] ?? {});
  const maxHp = getMaxHp(runState);
  const currentHp = Math.max(0, finite(runState.currentHp, maxHp));
  if (!(currentHp < maxHp * (effect.currentHpRatioBelow ?? 0))) return null;
  const key = `${battleId}:${skill.id}:battle_start`;
  if (runState.passiveUses[key]) return null;
  runState.passiveUses[key] = true;
  return { skillId: skill.id, skillName: skill.name, currentHp, maxHp, attackBonus: effect.attackBonus ?? 0, rounding: effect.rounding ?? "floor" };
}
