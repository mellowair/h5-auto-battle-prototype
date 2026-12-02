import { ANCIENT_UNITS, RUMBLING_PORTAL, reduceForTreasures } from "./ancientChallenges.js";
import { CHARACTER_DATA, COMBAT_RULES, STAGE_THREE_MINIONS } from "./characters.js";
import { evaluatePassive, getTreasureCombatModifiers, hasStoneMask } from "./progression.js";
import { GIANT_SPINAL_FLUID, GUN_DEVIL_FRAGMENT, SKILL_DATA, TREASURE_DATA } from "./skills.js";
import { chooseTangSummon, tangSummonStats, tangSummonVisual } from "./tangSummons.js";
import { GUN_DEVIL, HIDDEN_BOSS_RULES, SPINAL_SWORD_BY_PARTNER, YORU } from "./hiddenBoss.js";
import { TRIAL_RULES } from "./trial.js";

const MAHITO_ATTACK_BONUS = SKILL_DATA["mahito-domain"].levels[1].attackBonusPerRound;
const GRAVITY_HEAL_PER_LAYER = 300;
const effectivePassiveState = (state, runState) => state.agingSkillSuppression && runState
  ? { ...runState, passiveLevel: 1 } : runState;

function attachGravityHealing(state, unit, fallingDevil) {
  unit.entryPanelSpd = unit.spd;
  unit.spd = 1;
  unit.gravityStacks = 0;
  unit.gravityHealProgress = 0;
  let hp = unit.currentHp;
  Object.defineProperty(unit, "currentHp", { enumerable: true, configurable: true,
    get() { return hp; },
    set(next) {
      const restored = Math.max(0, Math.min(unit.maxHp, next) - Math.min(unit.maxHp, hp));
      hp = next;
      if (restored <= 0 || !fallingDevil.alive || unit.gravityStacks <= 0) return;
      const total = unit.gravityHealProgress + restored;
      const layersRemoved = Math.min(unit.gravityStacks, Math.floor(total / GRAVITY_HEAL_PER_LAYER));
      unit.gravityStacks -= layersRemoved;
      unit.gravityHealProgress = unit.gravityStacks > 0 ? total - layersRemoved * GRAVITY_HEAL_PER_LAYER : 0;
      state.gravityHealEvents.push({ type: "gravity-heal", round: state.round,
        targetId: unit.id, restored, layersRemoved, stacks: unit.gravityStacks,
        healingProgress: unit.gravityHealProgress });
    },
  });
}

export function initializeBattle(config = CHARACTER_DATA, options = {}) {
  const agingSkillSuppression = config.some((unit) => unit.id === "aging-devil" && unit.team === "enemy");
  const characters = config.map((character) => {
    const normalBonus = {
      bull_king: { def: 50 }, headless_knight: { atk: 100, def: -50 },
      anubis: { hp: 400 }, loki: { atk: 70 },
    }[character.normalPassiveId] ?? {};
    const coordinateHp = character.extraPassiveSkillIds?.includes("eren-coordinate") && !character.coordinateMaxHpApplied ? 600 : 0;
    const maxHp = (character.maxHp ?? character.hp) + (normalBonus.hp ?? 0) + coordinateHp;
    const currentHp = Math.max(0, Math.min(maxHp, (character.currentHp ?? character.hp) + (normalBonus.hp ?? 0)));
    const heavenly = character.extraPassiveSkillIds?.includes("heavenly-restriction-book");
    const disabledSkills = heavenly ? (character.skills ?? (character.skill ? [character.skill] : []))
      .filter((skill) => skill.type !== "passive") : [];
    const heavenlyAttackBonus = disabledSkills.reduce((sum, skill) => sum + 10 * (agingSkillSuppression ? 1 : skill.level ?? 1), 0);
    const bookDefense = character.extraPassiveSkillIds?.includes("iron-bell") &&
      !character.bookStatAppliedIds?.includes("iron-bell") ? 30 : 0;
    const bookAttack = character.extraPassiveSkillIds?.includes("armament-haki") &&
      !character.bookStatAppliedIds?.includes("armament-haki") ? 10 : 0;
    const entryDefense = Math.max(0, character.def + (normalBonus.def ?? 0) + bookDefense + heavenlyAttackBonus);
    const brickForce = character.extraPassiveSkillIds?.includes("brick-force");
    const usableSkills = (character.skills ?? (character.skill ? [character.skill] : []))
      .filter((skill) => !disabledSkills.some((disabled) => disabled.id === skill.id))
      .map((skill) => agingSkillSuppression && SKILL_DATA[skill.id]?.levels?.[1]
        ? { ...SKILL_DATA[skill.id], ...SKILL_DATA[skill.id].levels[1], level: 1 } : skill);
    return { ...character, atk: character.atk + (normalBonus.atk ?? 0) + heavenlyAttackBonus + bookAttack + (brickForce ? Math.floor(entryDefense * 2) : 0), def: brickForce ? 0 : entryDefense, spd: character.spd + heavenlyAttackBonus, entryDef: brickForce ? 0 : entryDefense, originalTeam: character.team, passiveLevel: agingSkillSuppression ? 1 : character.passiveLevel, skillLevelSuppressed: agingSkillSuppression, skill: usableSkills[0] ? { ...usableSkills[0] } : null, skills: usableSkills.map((skill) => ({ ...skill })), heavenlyAttackBonus, heavenlyDisabledSkillIds: disabledSkills.map((skill) => skill.id), heavenlyFasterActions: 0, heavenlyRestPending: false, heavenlyPunches: 0, heavenlyDamageReduction: false, undyingUsed: false, undyingActionHealUntilRound: 0, skillBookEffects: character.extraPassiveSkillIds?.filter((id) => SKILL_DATA[id]?.battleEffectAsset && SKILL_DATA[id].battleEffectAsset !== "assets/shop/skill-book.png") ?? [], maxHp, currentHp, alive: currentHp > 0, elitePassiveActive: false, elitePassiveLastRound: 0, freeWillTriggers: 0, damageTakenHits: 0, critRateBonus: (character.critRateBonus ?? 0) + (character.id === "kaneki" && ["kaneki-one-eye", "kaneki-one-eye-king"].includes(character.passiveSkillId) ? .20 : 0) + (character.passiveSkillId === "kaneki-one-eye" && !agingSkillSuppression && character.passiveLevel >= 2 ? 0.10 : 0), dodgeRateBonus: character.dodgeRateBonus ?? 0, baseDodgeRateBonus: character.dodgeRateBonus ?? 0, battleAttackBonus: 0, shieldHp: 0, tauntRounds: [], jinchurikiActive: false,
      evolutionBaseAtk: character.atk, pathsImmuneRemaining: character.passiveSkillId === "eren-paths" ? 1 : 0,
      pathsEmergencyUsed: false, oneEyeKingEmergencyUsed: false, oneEyeKingUntilRound: 0,
      oneEyeKingCritRateBonus: 0, baseCritRateBonus: (character.critRateBonus ?? 0) +
        (character.id === "kaneki" && ["kaneki-one-eye", "kaneki-one-eye-king"].includes(character.passiveSkillId) ? .20 : 0) +
        (character.passiveSkillId === "kaneki-one-eye" && !agingSkillSuppression && character.passiveLevel >= 2 ? .10 : 0),
      nineTailsLowHpActive: false, nineTailsLowHpBonus: 0, nineTailsTeammateBonus: 0,
      nineTailsTriggeredIds: [], chakraClones: character.extraPassiveSkillIds?.includes("naruto-chakra-clones") ? 2 : 0,
      giantRasenganCasts: 0, hardeningStacks: 0, hardeningCasts: 0, reflectStartRound: 0, reflectUntilRound: 0,
      warhammerVulnerableUntilRound: 0,
      meditationDharmaRounds: 0, dharmaAllyAttackBonus: 0, dharmaEnemyAttackPenalty: 0,
      reactiveAttackHits: 0, attackActionHits: 0,
      ...(character.phaseSkills ? { borosPhase: 1, borosEnteredRound: 0, borosLastGrowthRound: 0, meteorCasts: 0 } : {}),
      ...(character.id === "eren" ? { freeWillDefenseStacks: 0 } : {}),
      ...(character.elitePassiveId === "toji-heavenly-restriction" ? { fasterActions: 0, tojiFatigued: false, tojiRestPending: false, tojiResting: false } : {}),
      ...(["shin", "noi"].includes(character.id) ? { bereavementActive: false, bereavementAttackBonus: 0,
        bereavementDefenseBonus: 0, bereavementSourceId: null, reviveUsed: false } : {}),
      ...(character.elitePassiveId === "killer-queen" ? { hpSnapshots: [], bitesDustNextAvailableRound: 1 } : {}),
      ...(character.id === "armored-titan" ? { armorReductionStartRound: null, armorReductionUntilRound: null } : {}),
      ...(character.periodicPassive?.id === "colossal-steam-wave" ? { lastSteamRound: 0 } : {}),
      ...(character.id === "gilgamesh" ? { gilgameshCasts: 0 } : {}) };
  });
  for (const unit of characters) {
    unit.entryPanelStats = { maxHp: unit.maxHp, atk: unit.atk, def: unit.def, spd: unit.spd };
    if (unit.sealedCardPower) {
      unit.sealedCardAttackBonus = unit.entryPanelStats.atk;
      unit.sealedCardDefenseBonus = unit.entryPanelStats.def;
      unit.atk += unit.sealedCardAttackBonus;
      unit.def += unit.sealedCardDefenseBonus;
      unit.sealedCardPowerActive = true;
    }
    unit.sealedHeadFirstAttackAvailable = Boolean(unit.sealedHead);
    enforceDebuffImmunity(unit);
    unit.bleedBatches = unit.bleedStacks > 0
      ? [{ sourceId: null, targetId: unit.id, stacks: unit.bleedStacks, appliedRound: 1 }] : [];
    if (unit.id === "darkness-devil") unit.darknessPhaseBonus = 0;
    unit.quinqueGuardUses = 0;
    if (unit.whiteSpiritBlessing) unit.shieldHp = Math.max(unit.shieldHp, unit.def * 2);
  }
  const c0Boss = characters.find((character) => Number.isFinite(character.c0DamagePerRound));
  const state = {
    characters,
    round: 0,
    status: "ready",
    runCharacterState: options.runCharacterState ?? null,
    runCharacterStates: options.runCharacterStates ?? (options.runCharacterState ? { [options.runCharacterState.characterId]: options.runCharacterState } : {}),
    playerId: options.playerId ?? options.runCharacterState?.characterId ?? null,
    battleId: options.battleId ?? null,
    battleStartEffects: options.battleStartEffects?.map((effect) => ({ ...effect })) ?? [],
    c0: c0Boss ? { bossId: c0Boss.id, damagePerRound: c0Boss.c0DamagePerRound, completedRounds: 0, detonated: false, currentRound: 0, playerActionDone: false, bossActionDone: false } : null,
    bombs: [], nextBombId: 1,
    makima: characters.some((unit) => unit.id === "makima") ? { controlledOnce: false, controlledId: null, controlEndsAtRound: null, secondWave: false,
      deadMinions: [], nextBangRound: 4, lastBangRound: 0 } : null,
    gravityHealEvents: [],
    agingSkillSuppression,
    hiddenBoss: characters.some((unit) => unit.id === GUN_DEVIL.id)
      ? { phase: 1, phaseStartedRound: 1, convertedPartnerId: null,
        localTestYoruHp: characters.find((unit) => unit.id === GUN_DEVIL.id)?.localTestYoruHp ?? null,
        stageScale: characters.find((unit) => unit.id === GUN_DEVIL.id)?.hiddenBossScale ?? 1,
        fragmentCount: characters.find((unit) => unit.id === GUN_DEVIL.id)?.challengeFragmentCount ?? 0 } : null,
    random: Math.random,
  };
  const fallingDevil = characters.find((unit) => unit.id === "falling-devil" && unit.team === "enemy");
  if (fallingDevil) for (const unit of characters.filter((entry) => entry.team === "ally"))
    attachGravityHealing(state, unit, fallingDevil);
  if (state.battleId) for (const player of state.characters.filter((character) => character.team === "ally"))
    player.jinchurikiTriggered = false;
  return state;
}

const TIMED_STACK_DURATION = { burn: 7, poison: 3 };
const BLEED_DURATION_ROUNDS = 5;

function addTimedStacks(state, target, effect, stacks, source = null) {
  if (!canReceiveDebuff(target) || !stacks) return;
  (target[`${effect}Batches`] ??= []).push({
    stacks, expiresAt: state.round + TIMED_STACK_DURATION[effect], source,
  });
  target[`${effect}Stacks`] = (target[`${effect}Stacks`] ?? 0) + stacks;
  if (source === "night-guy") target.nightGuyBurnStacks = (target.nightGuyBurnStacks ?? 0) + stacks;
}

function expireTimedStacks(state, target, events) {
  for (const effect of Object.keys(TIMED_STACK_DURATION)) {
    const key = `${effect}Batches`;
    if (!target[key]?.length) continue;
    const active = target[key].filter((batch) => state.round < batch.expiresAt);
    if (active.length === target[key].length) continue;
    target[key] = active;
    target[`${effect}Stacks`] = active.reduce((total, batch) => total + batch.stacks, 0);
    if (effect === "burn") target.nightGuyBurnStacks = active.filter((batch) => batch.source === "night-guy")
      .reduce((total, batch) => total + batch.stacks, 0);
    events.push({ type: "timed-stack-expire", targetId: target.id, round: state.round, effect,
      stacks: target[`${effect}Stacks`], nightGuyBurnStacks: target.nightGuyBurnStacks });
  }
}

function canReceiveDebuff(target) { return target?.id !== "darkness-devil"; }

function hasActiveDebuff(state, target) {
  if (!canReceiveDebuff(target)) return false;
  const { round } = state;
  return target.bleedBatches?.some((batch) => round - batch.appliedRound < BLEED_DURATION_ROUNDS) ||
    target.burnStacks > 0 || target.poisonStacks > 0 || target.gravityStacks > 0 ||
    target.bulletHoleStacks > 0 || target.blackFlashHits > 0 || target.suffocating ||
    target.stageFourHealReduced || target.stunNextAction || target.ancientStunActions > 0 ||
    target.tojiRestPending || target.tojiResting || target.heavenlyRestPending ||
    (target.weaknessRound > 0 && target.weaknessRound === round) ||
    (target.frozenThroughRound > 0 && target.frozenThroughRound >= round) ||
    (target.silencedThroughRound > 0 && target.silencedThroughRound >= round) ||
    (target.gojoVulnerableUntilRound > 0 && target.gojoVulnerableUntilRound >= round) ||
    (target.warhammerVulnerableUntilRound > 0 && target.warhammerVulnerableUntilRound >= round) ||
    (target.undyingUsed && target.undyingActionHealUntilRound >= round) ||
    state.bombs.some((bomb) => bomb.targetId === target.id);
}

function enforceDebuffImmunity(target) {
  if (canReceiveDebuff(target)) return;
  target.bleedBatches = [];
  target.burnBatches = [];
  target.poisonBatches = [];
  for (const field of ["bleedStacks", "gunDevilBleedStacks", "burnStacks", "nightGuyBurnStacks",
    "poisonStacks", "bulletHoleStacks", "gravityStacks", "gravityHealProgress"])
    target[field] = 0;
  for (const field of ["silencedThroughRound", "frozenThroughRound", "weaknessRound",
    "gojoVulnerableUntilRound"])
    target[field] = 0;
  target.stunNextAction = false;
  target.suffocating = false;
  target.stageFourHealReduced = false;
}

function applyBleed(state, source, target, stacks, sourceKind = null) {
  if (!canReceiveDebuff(target) || !target.alive || stacks <= 0) return 0;
  const count = Math.floor(stacks);
  (target.bleedBatches ??= []).push({ sourceId: source?.id ?? null, targetId: target.id,
    stacks: count, appliedRound: state.round, sourceKind });
  target.bleedStacks = (target.bleedStacks ?? 0) + count;
  if (sourceKind === "gun-devil-ally")
    target.gunDevilBleedStacks = (target.gunDevilBleedStacks ?? 0) + count;
  return count;
}

function expireBleed(state, target) {
  const batches = target.bleedBatches ?? [];
  target.bleedBatches = batches.filter((entry) => state.round - entry.appliedRound < BLEED_DURATION_ROUNDS);
  target.bleedStacks = target.bleedBatches.reduce((total, entry) => total + entry.stacks, 0);
  target.gunDevilBleedStacks = target.bleedBatches.filter((entry) => entry.sourceKind === "gun-devil-ally")
    .reduce((total, entry) => total + entry.stacks, 0);
}

export function getActionOrder(state) {
  return state.characters.filter((c) => c.alive && c.currentHp > 0)
    .sort((a, b) => b.spd - a.spd || a.rosterOrder - b.rosterOrder)
    .flatMap((unit) => Array.from({ length: unit.nightGuyTripleActions ? 3 : unit.eightGatesExtraAction ? 2 : 1 }, () => unit));
}

export function chooseTarget(state, attacker, random = Math.random) {
  const candidates = state.characters.filter((c) => c.team !== attacker.team && c.alive && c.currentHp > 0);
  if (attacker.team === "enemy") {
    const taunter = candidates.find((c) => c.id === "eren" && c.tauntRounds?.includes(state.round));
    if (taunter) return taunter;
  }
  const frontRow = candidates.filter((c) => c.row === "front");
  const pool = frontRow.length ? frontRow : candidates;
  return pool.length ? pool[Math.floor(random() * pool.length)] : null;
}

function actionSkills(character, round = Infinity) {
  return (character.skills?.length ? character.skills : character.skill ? [character.skill] : [])
    .filter((skill) => (!skill.triggerType || skill.triggerType === "on_action") &&
      !(skill.id === "bites-the-dust" && round < (character.bitesDustNextAvailableRound ?? 1)));
}

export function skillTriggers(character, random = Math.random) {
  return actionSkills(character).some((skill) => random() < skill.chance);
}

export function triggeredSkill(character, random, round = 0) {
  if (character.apocalypseSwordOnly) return null;
  if (character.id === "kira" && round <= 4) return null;
  const phaseSkillId = character.phaseSkills?.[character.borosPhase];
  if (character.phaseSkills) {
    const config = SKILL_DATA[phaseSkillId];
    const skill = config?.levels?.[1] ? { ...config, ...config.levels[1], level: 1 } : null;
    return skill && random() < skill.chance ? skill : null;
  }
  const skills = actionSkills(character, round);
  // Every action skill rolls once; a random tie break keeps later skills from being suppressed.
  const ready = skills.filter((skill) => random() < skill.chance);
  if (ready.length === 0) return null;
  if (ready.length === 1) return ready[0];
  return ready[Math.min(ready.length - 1, Math.max(0, Math.floor(random() * ready.length)))];
}

export function calculateDamage(attacker, target, multiplier = 1) {
  // Negative DEF is permitted by battle debuffs; keep the divisor finite.
  const effectiveDef = Number.isFinite(target.def) ? Math.max(-99, target.def) : 0;
  const base = (attacker.atk * 100) / (100 + effectiveDef);
  return Math.max(1, Math.floor(base * multiplier));
}

function applyTojiExhaustion(_target, damage) { return damage; }

function applyNormalDamageReduction(target, damage) {
  if (damage <= 0) return 0;
  return Math.max(1, Math.floor(damage * (1 - Math.min(.99, target.damageReductionBonus ?? 0))));
}

function actionHealingBlocked(character, round, lifesteal = false) {
  return character.healingBlocked || (!lifesteal && character.stoneMaskHealingBlocked);
}

function actionLifestealRatio(character, round) {
  return character.undyingUsed && character.undyingActionHealUntilRound >= round ? .5 : 1;
}

function applyBattleHeal(character, requested) {
  const amount = Math.max(0, Math.floor(requested * (character.stageFourHealReduced ? .5 : 1)));
  const restored = Math.min(amount, Math.max(0, character.maxHp - character.currentHp));
  character.currentHp += restored;
  const excess = amount - restored;
  if (excess > 0 && character.shikonOverhealShield) character.shieldHp = (character.shieldHp ?? 0) + excess;
  return restored;
}

function healTangCompassionFromDamage(state, attacker, actualDamage) {
  if (actualDamage <= 0 || attacker.team !== "ally") return [];
  const tang = state.characters.find((unit) => unit.id === "tang" && unit.team === attacker.team &&
    unit.alive && unit.passiveSkillId === "tang-compassion" &&
    unit.currentHp < unit.maxHp * SKILL_DATA["tang-compassion"].levels[1].lowHpThreshold);
  if (!tang || actionHealingBlocked(tang, state.round)) return [];
  const amount = applyBattleHeal(tang,
    actualDamage * SKILL_DATA["tang-compassion"].levels[1].healFromAllyDamage);
  return amount ? [{ targetId: tang.id, amount, currentHp: tang.currentHp }] : [];
}

function combatAttack(character) {
  const multiplier = Math.max(0, 1 - (character.poisonStacks ?? 0) * .03 + (character.suffocating ? .30 : 0));
  return Math.max(0, Math.floor(character.atk * multiplier));
}

function combatDefense(character, round) {
  const defense = character.def
    + ((character.defenseBuffUntilRound ?? -1) >= round ? character.defenseBuff ?? 0 : 0)
    + ((character.wukongDefenseBuffUntilRound ?? -1) >= round ? character.wukongDefenseBuff ?? 0 : 0);
  return Math.floor(defense * Math.max(0, 1 - (character.poisonStacks ?? 0) * .03 - (character.suffocating ? .60 : 0)) *
    Math.pow(.95, character.blackFlashHits ?? 0));
}

export function getDodgeChance(character) {
  const normal = Number.isFinite(character.normalDodgeRate) ? character.normalDodgeRate
    : COMBAT_RULES.baseDodgeChance + character.spd * COMBAT_RULES.dodgePerSpeed + (character.dodgeRateBonus ?? 0);
  const whiteKanekiLowHp = character.id === "kaneki" && character.evolutionPhase === 2 &&
    character.currentHp < character.maxHp * .4;
  return Math.max(0, Math.min(COMBAT_RULES.maxDodgeChance, normal * (whiteKanekiLowHp ? 2 : 1)));
}

export function getSkillDodgeChance(character) {
  const normal = Number.isFinite(character.normalDodgeRate) ? character.normalDodgeRate
    : COMBAT_RULES.baseDodgeChance + character.spd * COMBAT_RULES.dodgePerSpeed + (character.dodgeRateBonus ?? 0);
  const skill = (Number.isFinite(character.skillDodgeRate) ? character.skillDodgeRate
    : normal * COMBAT_RULES.skillDodgeFactor) + (character.skillDodgeRateBonus ?? 0);
  const whiteKanekiLowHp = character.id === "kaneki" && character.evolutionPhase === 2 &&
    character.currentHp < character.maxHp * .4;
  return Math.max(0, Math.min(COMBAT_RULES.skillDodgeChanceCap, skill * (whiteKanekiLowHp ? 2 : 1)));
}

export function getCritChance(character) {
  if (character.id === "hakari" && character.hakariDiceRoll === 6) return 1;
  const conditional = (character.stageThreeKind === "arima" || character.quinqueCrit) && character.currentHp < character.maxHp * .6
    ? (character.stageThreeKind === "arima" ? .6 : character.quinqueCrit && character.quinqueGuard ? .5 : .3) : 0;
  return Math.max(0, Math.min(COMBAT_RULES.maxCritChance, (character.critChance ?? COMBAT_RULES.baseCritChance) + (character.critRateBonus ?? 0) + conditional + (character.id === "hakari" && character.hakariDiceRoll === 5 ? .5 : 0)));
}

export function handleDeath(character) {
  if (character.currentHp <= 0) {
    character.currentHp = 0;
    character.alive = false;
    if (character.id === "armored-titan") {
      character.armorReductionStartRound = null;
      character.armorReductionUntilRound = null;
    }
    return true;
  }
  return false;
}

function consumeQuinqueGuard(target, damage, random = Math.random) {
  if (damage <= 0 || !target.quinqueGuard || (target.quinqueGuardUses ?? 0) >= (target.quinqueCrit ? 3 : 2) || random() >= (target.quinqueCrit ? .25 : .15)) return false;
  target.quinqueGuardUses = (target.quinqueGuardUses ?? 0) + 1;
  return true;
}

function applyTrialDamage(state, target, requested, kind = "attack", quinqueChecked = false) {
  let amount = Math.max(0, Math.floor(requested));
  if (!amount || !target.alive) return { dealt: 0 };
  if (sukunaDomainActive(state, target)) return { dealt: 0, damageAdjusted: true, domainImmune: true };
  if (target.daylightDamageMultiplier && !target.darknessPhaseActive)
    amount = Math.floor(amount * target.daylightDamageMultiplier);
  if ((target.chakraClones ?? 0) > 10) amount = Math.floor(amount * .85);
  const makimaGuarded = target.id === "makima" && state.characters.some((unit) => unit.stageThreeMinion && unit.alive);
  if (makimaGuarded)
    amount = Math.floor(amount * .3);
  let odinReduction = null;
  let odinReductionVisual = false;
  if (target.trialPassive === "odin") {
    const cycleRound = (Math.max(1, state.round) - 1) % 5;
    odinReduction = cycleRound === 4 ? 0 : (5 - cycleRound) / 10;
    odinReductionVisual = target.odinReductionVisualRound !== state.round;
    target.odinReductionVisualRound = state.round;
    amount = Math.floor(amount * (1 - odinReduction));
    if (!amount) return { dealt: 0, odinReduction,
      odinReductionVisual, damageAdjusted: true };
  }
  if (target.trialPassive === "hidan" && kind !== "due") {
    target.delayedDamage ??= [];
    target.delayedDamage.push({ amount, dueRound: state.round + 3 });
    return { dealt: 0, delayedDamage: amount, dueRound: state.round + 3 };
  }
  if (target.trialPassive === "heracles" && target.heraclesTrialsActive) {
    if (kind === "attack" && target.heraclesHitsRemaining > 0) {
      target.heraclesHitsRemaining -= 1;
      if (target.heraclesHitsRemaining === 0) {
        target.currentHp = 0;
        return { dealt: 1, heraclesHitsRemaining: 0 };
      }
      return { dealt: 0, heraclesHitsRemaining: target.heraclesHitsRemaining };
    }
    if (kind !== "attack") return { dealt: 0, heraclesHitsRemaining: target.heraclesHitsRemaining };
  }
  const before = target.currentHp;
  const tang = state.characters.find((unit) => unit.id === "tang" && unit.team === target.team && unit.alive);
  const compassion = SKILL_DATA["tang-compassion"].levels[1];
  if (tang?.passiveSkillId === "tang-compassion" && tang.currentHp > tang.maxHp * compassion.highHpThreshold)
    amount = Math.max(1, Math.floor(amount * (1 - compassion.damageReduction)));
  if (target.pathsImmuneRemaining > 0) {
    target.pathsImmuneRemaining -= 1;
    return { dealt: 0, pathsImmune: true };
  }
  if (!quinqueChecked && consumeQuinqueGuard(target, amount, state.random))
    amount = Math.floor(amount * .2);
  const naruto = state.characters.find((unit) => unit.id === "naruto" && unit.team === target.team && unit.alive && unit.chakraClones > 0);
  const clonePassive = SKILL_DATA["naruto-chakra-clones"].levels[1];
  let cloneSpent = false;
  if (naruto && amount > 400 && state.random() < .4) {
    naruto.chakraClones -= 1;
    amount = Math.max(1, Math.floor(amount * .5));
    cloneSpent = true;
  }
  const sharedDamages = [];
  if (kind !== "shared" && tang && !tang.apocalypseSwordOnly && target.summonerId === tang.id && amount > 0) {
    const portion = Math.floor(amount * .1);
    if (portion > 0) {
      amount -= portion;
      const defended = calculateDamage({ atk: portion }, { def: combatDefense(tang, state.round) });
      const absorbed = Math.min(defended, tang.shieldHp ?? 0);
      tang.shieldHp = Math.max(0, (tang.shieldHp ?? 0) - absorbed);
      const result = applyTrialDamage(state, tang, defended - absorbed, "shared");
      handleDeath(tang);
      sharedDamages.push({ targetId: tang.id, amount: result.dealt, currentHp: tang.currentHp, shieldHp: tang.shieldHp, kind: "summon-protection" });
    }
  }
  if (kind !== "shared" && target === tang && tang.passiveSkillId === "tang-compassion" &&
      tang.currentHp < tang.maxHp * compassion.criticalHpThreshold) {
    const recipients = state.characters.filter((unit) => unit.team === tang.team && unit.id !== tang.id &&
      unit.alive && unit.currentHp > 0 && !unit.absorbedByBottle);
    if (recipients.length) {
      const shared = Math.floor(amount * compassion.sharedDamageRatio);
      amount -= shared;
      recipients.forEach((recipient, index) => {
        const portion = Math.floor(shared / recipients.length) + (index < shared % recipients.length ? 1 : 0);
        const absorbed = Math.min(portion, recipient.shieldHp ?? 0);
        recipient.shieldHp = Math.max(0, (recipient.shieldHp ?? 0) - absorbed);
        const result = applyTrialDamage(state, recipient, portion - absorbed, "shared");
        handleDeath(recipient);
        sharedDamages.push({ targetId: recipient.id, amount: result.dealt, currentHp: recipient.currentHp,
          shieldHp: recipient.shieldHp, kind: "compassion" });
      });
    }
  }
  if (target.id === "eren" && target.evolutionPhase === 2 &&
      (target.warhammerVulnerableUntilRound ?? 0) >= state.round)
    amount = Math.floor(amount * 1.1);
  const undyingTriggered = target.extraPassiveSkillIds?.includes("undying-subspecies") &&
    !target.undyingUsed && amount >= before;
  if (undyingTriggered) {
    target.undyingUsed = true;
    target.undyingActionHealUntilRound = state.round + 2;
    amount = Math.max(0, before - 1);
  }
  target.currentHp = Math.max(0, before - amount);
  let nightGuyTriggered = false;
  if (target.nightGuyEligible && !target.nightGuyActive && target.currentHp < target.maxHp * .3) {
    target.nightGuyActive = true;
    const scale = target.hiddenBossScale ?? 1;
    target.maxHp += Math.floor(500 * scale);
    target.hp = target.maxHp;
    target.currentHp = target.maxHp;
    target.atk += Math.floor(600 * scale);
    target.def += Math.floor(100 * scale);
    nightGuyTriggered = true;
    state.eventSink?.push({ type: "night-guy-transform", round: state.round, attackerId: target.id,
      currentHp: target.currentHp, maxHp: target.maxHp, atk: target.atk, def: target.def, spd: target.spd });
  }
  const actualHpLoss = before - target.currentHp;
  if (actualHpLoss > 0 && isMahoraga(target) && kind !== "eight-sword") {
    const hits = state.mahoragaHits ??= [];
    hits.push({ target, damage: actualHpLoss });
  }
  if (actualHpLoss > 0 && target.id === "sukuna" && target.currentHp > 0 &&
      !target.sukunaDomainUsed && target.currentHp <= target.maxHp * .7) {
    target.sukunaDomainUsed = true;
    target.sukunaDomainUntil = state.round + 1;
    target.sukunaDomainAttackBonus = SKILL_DATA["sukuna-hidden-passive"].levels[1].domainAttackBonus;
    target.atk += target.sukunaDomainAttackBonus;
    (state.ancientDomainEvents ??= []).push(target);
  }
  if (target.suffocating && actualHpLoss > 0) {
    target.maxHp = Math.max(1, target.maxHp - actualHpLoss);
    target.hp = target.maxHp;
    target.currentHp = Math.min(target.currentHp, target.maxHp);
  }
  if (target.trialPassive === "heracles" && !target.heraclesTrialsActive && target.currentHp === 0) {
    target.currentHp = 1;
    target.heraclesTrialsActive = true;
    target.heraclesHitsRemaining = 6;
    target.atk = Math.max(0, target.atk - 100);
    return { dealt: before - 1, heraclesAwakened: true, heraclesHitsRemaining: 6,
      heraclesAttackAfter: target.atk };
  }
  let emergencyHeal = 0;
  if (target.passiveSkillId === "eren-paths" && !target.pathsEmergencyUsed && !target.healingBlocked && !target.stoneMaskHealingBlocked &&
      target.currentHp < target.maxHp * .2) {
    target.pathsEmergencyUsed = true;
    emergencyHeal = applyBattleHeal(target, target.maxHp * .5);
    target.alive = target.currentHp > 0;
  }
  const oneEyeKingTriggered = target.passiveSkillId === "kaneki-one-eye-king" && !target.oneEyeKingEmergencyUsed && target.currentHp < target.maxHp * .4;
  if (oneEyeKingTriggered) {
    target.oneEyeKingEmergencyUsed = true;
    target.oneEyeKingUntilRound = state.round + SKILL_DATA["kaneki-one-eye-king"].levels[1].durationRounds - 1;
    target.oneEyeKingCritRateBonus = SKILL_DATA["kaneki-one-eye-king"].levels[1].critRateBonus;
    target.critRateBonus = (target.critRateBonus ?? 0) + target.oneEyeKingCritRateBonus;
  }
  if (target.team === "ally") {
    const nineTails = state.characters.find((unit) => unit.id === "naruto" && unit.team === target.team && unit.alive);
    if (nineTails) syncNineTailsPassive(nineTails, state);
  }
  return { dealt: before - Math.max(0, before - amount), emergencyHeal, nightGuyTriggered, cloneSpent, odinReduction, odinReductionVisual,
    undyingTriggered, undyingActionHealUntilRound: undyingTriggered ? target.undyingActionHealUntilRound : null,
    oneEyeKingTriggered, oneEyeKingUntilRound: oneEyeKingTriggered ? target.oneEyeKingUntilRound : null,
    oneEyeKingCritRateBonus: oneEyeKingTriggered ? target.oneEyeKingCritRateBonus : 0,
    clonesRemaining: cloneSpent ? naruto.chakraClones : null,
    sharedDamage: sharedDamages[0] ?? null, sharedDamages,
    damageAdjusted: amount !== Math.floor(requested) };
}

function syncNineTailsPassive(unit, state) {
  if (unit.passiveSkillId !== "naruto-nine-tails-bond") return;
  const passive = SKILL_DATA["naruto-nine-tails-bond"].levels[1];
  const low = unit.currentHp > 0 && unit.currentHp < unit.maxHp * passive.lowHpThreshold;
  const lowTeammates = state.characters.filter((entry) => entry.team === unit.team && entry.originalTeam === "ally" &&
    entry.id !== unit.id && !entry.summonerId &&
    (entry.currentHp <= 0 || entry.currentHp < entry.maxHp * passive.teammateThreshold));
  const teammateLow = lowTeammates.length > 0;
  const selfBonus = low ? Math.floor(unit.evolutionBaseAtk * passive.attackBonusRatio) : 0;
  const teamBonus = teammateLow ? Math.floor(unit.evolutionBaseAtk * passive.teammateAttackBonusRatio) : 0;
  unit.atk += selfBonus - unit.nineTailsLowHpBonus + teamBonus - unit.nineTailsTeammateBonus;
  unit.nineTailsLowHpBonus = selfBonus;
  unit.nineTailsTeammateBonus = teamBonus;
  unit.nineTailsTriggeredIds = lowTeammates.map((entry) => entry.id);
  unit.nineTailsLowHpActive = low;
}

function healScorpionAllies(state, target, actualDamage) {
  const healed = [];
  if (actualDamage <= 0 || target.trialPassive !== "scorpion_lailai") return healed;
  const amount = Math.floor(actualDamage * .3);
  for (const ally of state.characters.filter((unit) => unit.team === target.team && unit.alive && unit.currentHp > 0 && !unit.healingBlocked && !unit.stoneMaskHealingBlocked)) {
    const restored = applyBattleHeal(ally, amount);
    if (restored) healed.push({ targetId: ally.id, amount: restored, currentHp: ally.currentHp });
  }
  return healed;
}

function resolveApocalypseSword(state) {
  const owners = state.characters.filter((unit) => unit.originalTeam === "ally" && !unit.summonerId &&
    unit.extraPassiveSkillIds?.includes("apocalypse-knight") && !unit.apocalypseSwordTriggered);
  for (const owner of owners) {
    const partner = state.characters.find((unit) => unit.originalTeam === "ally" && !unit.summonerId &&
      unit.id !== owner.id && !unit.spinalSwordConverted);
    if (!partner) continue;
    const ownerAlive = owner.alive && owner.currentHp > 0;
    const partnerAlive = partner.alive && partner.currentHp > 0;
    const level = owner.apocalypseKnightLevel ?? 1;
    const sword = !ownerAlive && partnerAlive ? owner : level >= 2 && ownerAlive && !partnerAlive ? partner : null;
    const recipient = sword === owner ? partner : sword === partner ? owner : null;
    if (!sword || !recipient || recipient.team !== "ally" || sword.absorbedByBottle || partner.absorbedByBottle) continue;
    owner.apocalypseSwordTriggered = true;
    sword.spinalSwordConverted = true;
    sword.apocalypseSwordConverted = true;
    sword.alive = false;
    sword.currentHp = 0;
    const ratio = sword === owner ? .5 : .4;
    const absorbed = Object.fromEntries(["maxHp", "atk", "def", "spd"].map((stat) =>
      [stat, Math.floor((sword.entryPanelStats?.[stat] ?? sword[stat] ?? 0) * ratio)]));
    const requestedHeal = Math.floor(recipient.maxHp * ratio);
    for (const stat of ["maxHp", "atk", "def", "spd"]) recipient[stat] += absorbed[stat];
    const healed = actionHealingBlocked(recipient, state.round) ? 0 : applyBattleHeal(recipient, requestedHeal);
    recipient.apocalypseSwordBonus = absorbed;
    recipient.apocalypseSwordAsset = SPINAL_SWORD_BY_PARTNER[sword.id] ?? null;
    if (sword === owner) {
      recipient.apocalypseSwordOnly = true;
      recipient.skills = [];
      recipient.skill = null;
      recipient.extraPassiveSkillIds = [];
      recipient.passiveSkillId = null;
      recipient.normalPassiveId = null;
      recipient.skillBookEffects = [];
      recipient.jinchurikiActive = false;
      recipient.chakraClones = 0;
      recipient.pathsImmuneRemaining = 0;
      recipient.nineTailsLowHpActive = false;
      recipient.nineTailsTriggeredIds = [];
      recipient.atk = Math.max(0, recipient.atk - (recipient.nineTailsLowHpBonus ?? 0) - (recipient.nineTailsTeammateBonus ?? 0));
      recipient.nineTailsLowHpBonus = 0;
      recipient.nineTailsTeammateBonus = 0;
    }
    const dismissedIds = [];
    for (const summon of state.characters.filter((unit) => unit.summonerId === sword.id && unit.alive)) {
      summon.alive = false;
      summon.currentHp = 0;
      dismissedIds.push(summon.id);
    }
    state.eventSink?.push({ type: "apocalypse-sword", round: state.round, holderId: owner.id,
      swordId: sword.id, recipientId: recipient.id, absorbed, healed,
      currentHp: recipient.currentHp, maxHp: recipient.maxHp, swordOnly: sword === owner,
      swordAsset: recipient.apocalypseSwordAsset, dismissedIds });
  }
}

function livingUnit(unit) { return unit.alive && unit.currentHp > 0; }
function isMahoraga(unit) { return ["mahoraga", "mahoraga-ally"].includes(unit.id); }
function sukunaDomainActive(state, unit) {
  return unit.id === "sukuna" && unit.sukunaDomainUntil != null && state.round <= unit.sukunaDomainUntil;
}

function ancientStrike(state, source, target, base, { trueDamage = true, ignoreDef = 0, kind = "attached", stun = 0 } = {}) {
  if (!livingUnit(target) || (trueDamage && target.team === source.team)) return null;
  const immune = sukunaDomainActive(state, target);
  const requested = immune ? 0 : trueDamage ? base : calculateDamage({ atk: base },
    { def: combatDefense(target, state.round) * (1 - ignoreDef) });
  const shieldAbsorbed = Math.min(requested, target.shieldHp ?? 0);
  target.shieldHp = (target.shieldHp ?? 0) - shieldAbsorbed;
  const before = target.currentHp;
  applyTrialDamage(state, target, requested - shieldAbsorbed, kind);
  const targetDied = handleDeath(target);
  if (stun && !targetDied && canReceiveDebuff(target))
    target.ancientStunActions = Math.max(target.ancientStunActions ?? 0, stun);
  return { targetId: target.id, actualDamage: Math.max(0, before - target.currentHp),
    targetHp: target.currentHp, targetMaxHp: target.maxHp, targetShield: target.shieldHp, targetDied };
}

function emitAncient(state, type, actor, fields = {}) {
  state.eventSink?.push({ type, round: state.round, attackerId: actor.id, ...fields });
}

function summonAncientUnit(state, boss, template, overrides = {}) {
  const unit = initializeBattle([{ ...template, ...overrides }]).characters[0];
  unit.summonerId = boss.id;
  unit.ancientSpawnRound = Math.max(1, state.round);
  state.characters.push(unit);
  emitAncient(state, "summon", boss, { summonerId: boss.id, skillName: boss.id === "sukuna" ? "召唤魔虚罗" : "艾尔迪亚人的召唤",
    character: { ...unit } });
  return unit;
}

function startsRumbling(state, hits) {
  if (state.ymirRumblingStarted || !hits.length) return false;
  state.ymirRumblingStarted = true;
  return true;
}

function livingRumblingCount(state, boss) {
  return state.characters.filter((unit) => unit.rumblingTitan && unit.team === boss.team && livingUnit(unit)).length;
}

function summonRumbling(state, boss, quantity) {
  const titan = ANCIENT_UNITS["rumbling-titan"];
  for (let i = 0; i < quantity && livingUnit(boss); i += 1) {
    if (livingRumblingCount(state, boss) >= 3) {
      const hits = state.characters.filter((unit) => unit.team !== boss.team && livingUnit(unit))
        .map((target) => ancientStrike(state, boss, target, 2000));
      emitAncient(state, "ancient-impact", boss, { label: "地鸣溢出", hits,
        rumblingStarted: startsRumbling(state, hits) });
      continue;
    }
    state.nextRumblingId = (state.nextRumblingId ?? 0) + 1;
    summonAncientUnit(state, boss, titan, {
      id: `rumbling-titan-${state.nextRumblingId}`, rumblingTitan: true, summonAuraAsset: RUMBLING_PORTAL,
      def: reduceForTreasures(titan.def, boss.challengeFluidCount ?? 0, 7),
    });
  }
}

function resolveMahoragaHits(state) {
  const hits = (state.mahoragaHits ?? []).splice(0);
  for (const { target, damage } of hits) {
    if (!livingUnit(target)) continue;
    const enemy = target.team === "enemy";
    const growth = enemy ? 500 : 300;
    if ((target.mahoragaGrowth ?? 0) < (enemy ? 8 : 6)) {
      target.mahoragaGrowth = (target.mahoragaGrowth ?? 0) + 1;
      target.def += enemy ? 50 : 30;
      target.hp = target.maxHp += growth;
      applyBattleHeal(target, growth);
      emitAncient(state, "ancient-growth", target, { targetHp: target.currentHp, targetMaxHp: target.maxHp, def: target.def });
    }
    const threshold = enemy ? 3000 : 1500;
    target.mahoragaDamage = (target.mahoragaDamage ?? 0) + damage;
    while (target.mahoragaDamage >= threshold) {
      const victims = state.characters.filter((unit) => unit !== target && livingUnit(unit));
      if (!victims.length) break;
      target.mahoragaDamage -= threshold;
      const share = Math.floor(threshold / victims.length);
      const strikes = victims.map((victim, index) => ancientStrike(state, target, victim,
        share + Number(index < threshold % victims.length), { trueDamage: false, ignoreDef: enemy ? .3 : .1, kind: "eight-sword" }));
      emitAncient(state, "ancient-impact", target, { label: "八握剑", projectileAsset: target.slashAsset, hits: strikes });
    }
  }
}

function resolveAncientTransitions(state) {
  resolveMahoragaHits(state);
  for (const titan of state.characters.filter((unit) => unit.rumblingTitan && !livingUnit(unit) && !unit.rumblingDeathHandled)) {
    titan.rumblingDeathHandled = true;
    if (!titan.rumblingStamped) {
      const targets = state.characters.filter((unit) => unit.team !== titan.team && livingUnit(unit) && canReceiveDebuff(unit));
      for (const target of targets) target.ancientStunActions = Math.max(target.ancientStunActions ?? 0, 1);
      emitAncient(state, "ancient-impact", titan, { label: "地鸣巨人倒地：敌方全体眩晕", hits: [] });
    }
    const founder = state.characters.find((unit) => unit.id === "ymir" && unit.founderActive && livingUnit(unit));
    if (founder) {
      const amount = Math.min(400, founder.currentHp);
      founder.currentHp -= amount;
      const targetDied = handleDeath(founder);
      emitAncient(state, "ancient-impact", titan, { label: "始祖尤弥尔失去 400 HP",
        hits: [{ targetId: founder.id, actualDamage: amount, targetHp: founder.currentHp, targetMaxHp: founder.maxHp,
          targetShield: founder.shieldHp ?? 0, targetDied }] });
    }
  }
  const ymir = state.characters.find((unit) => unit.id === "ymir");
  if (ymir && !livingUnit(ymir) && !ymir.founderActive && state.characters.some((unit) => unit.team === "ally" && livingUnit(unit))) {
    const form = initializeBattle([{ ...ANCIENT_UNITS["founder-ymir"], id: "ymir" }]).characters[0];
    Object.assign(ymir, form, { founderActive: true, ancientPhaseRound: state.round, ancientOpened: true });
    emitAncient(state, "ancient-form", ymir, { character: { ...ymir } });
    summonRumbling(state, ymir, Math.max(0, 3 - livingRumblingCount(state, ymir)));
  }
  const sukuna = state.characters.find((unit) => unit.id === "sukuna" && livingUnit(unit));
  if (sukuna && !sukuna.mahoragaSummoned && sukuna.currentHp <= sukuna.maxHp * .5) {
    sukuna.mahoragaSummoned = true;
    summonAncientUnit(state, sukuna, ANCIENT_UNITS.mahoraga);
  }
  for (const wearer of state.characters.filter((unit) => !livingUnit(unit) && !unit.giantHomeUsed &&
    unit.extraPassiveSkillIds?.includes("giant-home") && !unit.spinalSwordConverted && !unit.absorbedByBottle)) {
    wearer.giantHomeUsed = true;
    wearer.giantHome = true;
    wearer.ancientSpawnRound = state.round + 1;
    wearer.currentHp = wearer.maxHp;
    wearer.alive = true;
    wearer.skills = [];
    wearer.skill = null;
    wearer.passiveSkillId = null;
    wearer.extraPassiveSkillIds = [];
    wearer.normalPassiveId = null;
    wearer.apocalypseKnightLevel = null;
    wearer.gojoDomainUntilRound = 0;
    wearer.jinchurikiActive = false;
    wearer.chakraClones = 0;
    wearer.pathsImmuneRemaining = 0;
    const titan = ANCIENT_UNITS["rumbling-titan"];
    Object.assign(wearer, { asset: titan.asset, visualId: titan.visualId, animations: titan.animations });
    emitAncient(state, "ancient-form", wearer, { character: { ...wearer } });
  }
}

function advanceAncientChallenge(state) {
  const ymir = state.characters.find((unit) => unit.id === "ymir" && livingUnit(unit));
  if (ymir && !ymir.ancientOpened) {
    ymir.ancientOpened = true;
    ymir.ancientPhaseRound = 1;
    summonRumbling(state, ymir, 1);
  } else if (ymir && state.round > ymir.ancientPhaseRound && (state.round - ymir.ancientPhaseRound) % 4 === 0)
    summonRumbling(state, ymir, ymir.founderActive ? 2 : 1);

  if (ymir?.founderGrab && state.round >= ymir.founderGrab.resolveRound) {
    const grab = ymir.founderGrab;
    ymir.founderGrab = null;
    ymir.founderNextGrabRound = state.round + 1;
    const victim = state.characters.find((unit) => unit.id === grab.targetId);
    let hits = [];
    if (grab.hits < 4) {
      if (victim && livingUnit(victim)) {
        const amount = victim.currentHp;
        victim.currentHp = 0;
        handleDeath(victim);
        hits.push({ targetId: victim.id, actualDamage: amount, targetHp: 0, targetMaxHp: victim.maxHp, targetDied: true });
      }
      hits.push(...state.characters.filter((unit) => unit.team !== ymir.team && livingUnit(unit))
        .map((unit) => ancientStrike(state, ymir, unit, 1000)));
    } else if (victim && livingUnit(victim)) {
      const titans = livingRumblingCount(state, ymir);
      if (titans) hits = [ancientStrike(state, ymir, victim, titans * combatAttack(ymir), { trueDamage: false })];
    }
    emitAncient(state, "ancient-impact", ymir, { label: grab.hits < 4 ? "始祖处决" : "处决中断", animation: "impact", hits });
  }
  const sukuna = state.characters.find((unit) => unit.id === "sukuna" && livingUnit(unit));
  if (sukuna?.sukunaDomainUntil != null && !sukunaDomainActive(state, sukuna)) {
    sukuna.sukunaDomainUntil = null;
    sukuna.atk -= sukuna.sukunaDomainAttackBonus ?? 0;
    sukuna.sukunaDomainAttackBonus = 0;
    emitAncient(state, "ancient-domain", sukuna, { active: false, effectiveAtk: sukuna.atk });
  }
}

function advanceRumblingUnit(state, unit) {
  if (!unit.rumblingTitan && !unit.giantHome) return false;
  if (unit.rumblingStamped) return true;
  const age = state.round - unit.ancientSpawnRound + 1;
  if (age < 1 || unit.ancientLastAdvanceRound === state.round) return true;
  unit.ancientLastAdvanceRound = state.round;
  const steps = unit.rumblingTitan ? (unit.rumblingAdvanceCount ?? 0) + 1 : age;
  if (unit.rumblingTitan) unit.rumblingAdvanceCount = steps;
  emitAncient(state, "ancient-advance", unit, { age: steps });
  const stompRound = unit.rumblingTitan ? SKILL_DATA["rumbling-forward"].levels[1].stompRound : 5;
  if (steps >= stompRound) {
    unit.rumblingStamped = true;
    const hits = state.characters.filter((target) => target.team !== unit.team && livingUnit(target))
      .map((target) => ancientStrike(state, unit, target, unit.giantHome ? combatAttack(unit) : 1000, { stun: 1 }));
    emitAncient(state, "ancient-impact", unit, { label: "践踏", hits,
      rumblingStarted: Boolean(unit.rumblingTitan && startsRumbling(state, hits)) });
    if (unit.rumblingTitan) {
      unit.rumblingDeathHandled = true;
      unit.alive = false;
      unit.currentHp = 0;
      emitAncient(state, "ancient-leave", unit, { label: "地鸣巨人离场" });
    }
  }
  return true;
}

export function isBattleOver(state) {
  if (state.forcedOutcome) return state.forcedOutcome;
  for (const boss of (state.ancientDomainEvents ?? []).splice(0))
    emitAncient(state, "ancient-domain", boss, { active: true, effectiveAtk: boss.atk });
  for (const unit of (state.mahoragaHeals ?? []).splice(0))
    emitAncient(state, "ancient-growth", unit, { targetHp: unit.currentHp, targetMaxHp: unit.maxHp, def: unit.def });
  resolveAncientTransitions(state);
  resolveApocalypseSword(state);
  const livingTeams = new Set(state.characters.filter((c) => c.alive && c.currentHp > 0).map((c) => c.team));
  if (!livingTeams.has("ally")) return "defeat";
  if (livingTeams.has("enemy") && !state.bombs.length && state.characters.filter(livingUnit).every((unit) =>
    (isMahoraga(unit) || (unit.giantHome && unit.rumblingStamped)) &&
    !unit.bleedStacks && !unit.burnStacks && !unit.poisonStacks && !unit.delayedDamage?.length)) return "defeat";
  if (state.hiddenBoss) {
    if (state.hiddenBoss.phase === 2) {
      return state.characters.find((unit) => unit.id === YORU.id)?.alive ? null : "victory";
    }
    const gun = state.characters.find((unit) => unit.id === GUN_DEVIL.id);
    if (gun?.alive) return null;
    const partner = state.characters.find((unit) => unit.originalTeam === "ally" &&
      unit.id !== state.playerId && !unit.summonerId);
    const yoruSkillConfig = SKILL_DATA["yoru-gun-summon"];
    const yoruSkill = { ...yoruSkillConfig, ...yoruSkillConfig.levels[1], level: 1 };
    const yoru = initializeBattle([{ ...YORU, rosterOrder: 2, skills: [yoruSkill], skill: yoruSkill }]).characters[0];
    const hiddenScale = state.hiddenBoss.stageScale ?? 1;
    for (const stat of ["maxHp", "atk", "def", "spd"]) {
      yoru[stat] = Math.floor(yoru[stat] * hiddenScale);
      yoru.entryPanelStats[stat] = yoru[stat];
    }
    const absorbed = Object.fromEntries(["maxHp", "atk", "def", "spd"].map((stat) =>
      [stat, Math.floor((partner?.[stat] ?? 0) * .7)]));
    for (const stat of ["maxHp", "atk", "def", "spd"]) yoru[stat] += absorbed[stat];
    yoru.maxHp = reduceForTreasures(yoru.maxHp, state.hiddenBoss.fragmentCount, 5, 1);
    if (state.hiddenBoss.fragmentCount) yoru.entryPanelStats.maxHp = yoru.maxHp;
    yoru.hp = yoru.maxHp;
    yoru.currentHp = yoru.maxHp;
    if (state.hiddenBoss.localTestYoruHp === 1) {
      yoru.hp = 1;
      yoru.maxHp = 1;
      yoru.currentHp = 1;
      yoru.entryPanelStats.maxHp = 1;
    }
    const dismissedIds = [];
    if (partner) {
      partner.spinalSwordConverted = true;
      partner.alive = false;
      partner.currentHp = 0;
      dismissedIds.push(partner.id);
      state.hiddenBoss.convertedPartnerId = partner.id;
      for (const summon of state.characters.filter((unit) => unit.summonerId === partner.id && unit.alive)) {
        summon.alive = false;
        summon.currentHp = 0;
        dismissedIds.push(summon.id);
      }
    }
    state.hiddenBoss.phase = 2;
    state.hiddenBoss.phaseStartedRound = state.round + 1;
    state.characters.push(yoru);
    state.eventSink?.push({ type: "hidden-boss-phase", round: state.round, gunId: gun.id,
      yoru: { ...yoru }, partnerId: partner?.id ?? null, dismissedIds, absorbed,
      swordAsset: SPINAL_SWORD_BY_PARTNER[partner?.id] ?? null });
    return null;
  }
  const makima = state.characters.find((c) => c.id === "makima");
  if (makima && !makima.alive) return "victory";
  if (state.characters.some((unit) => ["shin", "noi"].includes(unit.id) && unit.reviveAtRound != null)) return null;
  if (!livingTeams.has("enemy")) return "victory";
  return null;
}

function resolveSilverBottle(state, events) {
  const silver = state.characters.find((unit) => unit.id === "silver-king" && unit.alive && unit.currentHp > 0);
  if (!silver || state.round !== 4 || state.silverBottleUsed) return;
  state.silverBottleUsed = true;
  const allies = state.characters.filter((unit) => unit.originalTeam === "ally" && !unit.summonerId && unit.alive && unit.currentHp > 0);
  const dealtBy = new Map(allies.map((unit) => [unit.id, 0]));
  for (const event of events) if (dealtBy.has(event.attackerId) && Number.isFinite(event.actualDamage) && event.actualDamage > 0) {
    const victim = state.characters.find((unit) => unit.id === event.targetId);
    if (victim && victim.originalTeam !== "ally") dealtBy.set(event.attackerId, dealtBy.get(event.attackerId) + event.actualDamage);
  }
  const target = allies.sort((a, b) => dealtBy.get(b.id) - dealtBy.get(a.id) || a.rosterOrder - b.rosterOrder)[0];
  if (!target) return;
  const targetHpBefore = target.currentHp;
  target.absorbedByBottle = true;
  target.alive = false;
  const dismissedIds = [];
  for (const summon of state.characters.filter((unit) => unit.summonerId === target.id && unit.alive)) {
    summon.absorbedByBottle = true;
    summon.alive = false;
    dismissedIds.push(summon.id);
  }
  const kingHits = [];
  for (const king of state.characters.filter((unit) => unit.team === silver.team &&
      unit.alive && unit.currentHp > 0)) {
    const before = king.currentHp;
    const requested = Math.floor(targetHpBefore * .6);
    const shieldAbsorbed = Math.min(requested, king.shieldHp ?? 0);
    king.shieldHp = Math.max(0, (king.shieldHp ?? 0) - shieldAbsorbed);
    applyTrialDamage(state, king, requested - shieldAbsorbed, "attached");
    const targetDied = handleDeath(king);
    kingHits.push({ targetId: king.id, actualDamage: before - king.currentHp,
      targetHp: king.currentHp, targetShield: king.shieldHp, shieldAbsorbed, targetDied });
  }
  events.push({ type: "silver-bottle", round: state.round, attackerId: silver.id, targetId: target.id,
    damageDealt: dealtBy.get(target.id), targetHpBefore, dismissedIds, kingHits });
  syncTangSummons(state, events);
}

export function resolveFallingRoundEnd(state) {
  const devil = state.characters.find((unit) => unit.id === "falling-devil" && unit.team === "enemy" && unit.alive);
  if (!devil || state.round < 3 || state.round % 3 !== 0) return [];
  const hits = [];
  const executions = [];
  const healingBeforeFall = state.gravityHealEvents.splice(0);
  for (const target of state.characters.filter((unit) => unit.originalTeam === "ally" && unit.alive && unit.currentHp > 0)) {
    const baseDamage = target.entryPanelSpd * 4 + 250;
    const afterDefense = calculateDamage({ atk: baseDamage }, { def: combatDefense(target, state.round) });
    let reduced = afterDefense;
    if (target.id === "tang" && state.characters.some((unit) => unit.summonerId === "tang" && unit.alive && unit.currentHp > 0))
      reduced = Math.max(1, Math.floor(reduced * .8));
    if (Number.isFinite(target.damageTakenMultiplier) && target.damageTakenMultiplier !== 1) reduced = Math.floor(reduced * target.damageTakenMultiplier);
    reduced = applyNormalDamageReduction(target, reduced);
    const shieldAbsorbed = Math.min(reduced, target.shieldHp ?? 0);
    target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - shieldAbsorbed);
    const before = target.currentHp;
    const protection = applyTrialDamage(state, target, reduced - shieldAbsorbed, "attached");
    const actualDamage = Math.max(0, before - target.currentHp);
    const fellDead = handleDeath(target);
    const hpAfterFall = target.currentHp;
    const shieldHpAfterFall = target.shieldHp;
    healingBeforeFall.push(...state.gravityHealEvents.splice(0));
    let fallStacks = target.gravityStacks;
    if (!fellDead) {
      fallStacks = target.gravityStacks = Math.min(4, target.gravityStacks + 1);
      if (fallStacks >= 4) {
        const defenseAtTrigger = combatDefense(target, state.round);
        if (defenseAtTrigger > 260) {
          const hit = resolveTrueDamageSkill(state, devil, target,
            { ...SKILL_DATA["falling-main-course"], level: 1 }, 800);
          executions.push({ type: "gravity-main-course-damage", round: state.round, attackerId: devil.id,
            targetId: target.id, defenseAtTrigger, requestedDamage: 800,
            actualDamage: hit.actualDamage, shieldAbsorbed: hit.shieldAbsorbed,
            shieldHp: hit.targetShield, hpAfter: hit.targetHp, targetDied: hit.targetDied,
            stacks: target.gravityStacks });
          executions.push(...state.gravityHealEvents.splice(0));
        } else {
          target.currentHp = 0;
          target.alive = false;
          executions.push({ type: "gravity-execution", round: state.round, attackerId: devil.id,
            targetId: target.id, stacks: fallStacks, hpAfter: 0 });
        }
      }
    }
    hits.push({ targetId: target.id, entryPanelSpd: target.entryPanelSpd, baseDamage,
      afterDefense, actualDamage, shieldAbsorbed, shieldHp: shieldHpAfterFall,
      hpAfter: hpAfterFall, stacks: fallStacks, fellDead, protection });
  }
  const missingHp = Math.max(0, devil.maxHp - devil.currentHp);
  const healedAmount = hits.length ? Math.floor(missingHp * .15) : 0;
  devil.currentHp = Math.min(devil.maxHp, devil.currentHp + healedAmount);
  return [...healingBeforeFall,
    { type: "gravity-fall", round: state.round, attackerId: devil.id, hits,
      healedAmount, devilHpAfter: devil.currentHp, devilMaxHp: devil.maxHp }, ...executions];
}

function summonMakimaMinion(state, id, events) {
  if (state.characters.some((unit) => unit.id === id)) return;
  const template = STAGE_THREE_MINIONS[id];
  const skills = (template.activeSkills ?? []).map((skillId) => {
    const config = SKILL_DATA[skillId];
    return { ...config, ...config.levels[1], level: 1 };
  });
  const summoned = { ...template, maxHp: template.hp, currentHp: template.hp, alive: true,
    originalTeam: "enemy", rosterOrder: state.characters.length + 1, skills, skill: skills[0] ?? null };
  state.characters.push(summoned);
  events.push({ type: "summon", round: state.round, summonerId: "makima", passiveName: "武器人", character: { ...summoned } });
}

function syncShinNoiBereavement(state, events) {
  const shin = state.characters.find((unit) => unit.id === "shin");
  const noi = state.characters.find((unit) => unit.id === "noi");
  if (!shin || !noi) return;
  for (const [unit, partner] of [[shin, noi], [noi, shin]]) {
    const active = unit.alive && !partner.alive && partner.reviveAtRound != null;
    if (active && !unit.bereavementActive) {
      unit.bereavementAttackBonus = unit.atk;
      unit.atk += unit.bereavementAttackBonus;
      unit.bereavementDefenseBonus = 100;
      unit.bereavementSourceId = partner.id;
      unit.def += unit.bereavementDefenseBonus;
      unit.bereavementActive = true;
      events.push({ type: "stage3-bereavement", round: state.round, attackerId: unit.id,
        sourceId: partner.id, attackBonus: unit.bereavementAttackBonus,
        defenseBonus: unit.bereavementDefenseBonus, currentAtk: unit.atk, currentDef: unit.def });
    } else if (!active && unit.bereavementActive) {
      unit.atk -= unit.bereavementAttackBonus;
      unit.def -= unit.bereavementDefenseBonus;
      unit.bereavementAttackBonus = 0;
      unit.bereavementDefenseBonus = 0;
      unit.bereavementSourceId = null;
      unit.bereavementActive = false;
      events.push({ type: "stage3-bereavement-end", round: state.round, attackerId: unit.id,
        currentAtk: unit.atk, currentDef: unit.def });
    }
  }
}

export function resolveStageThreeDeaths(state, events = []) {
  const makima = state.characters.find((unit) => unit.id === "makima");
  if (makima && !makima.alive) {
    for (const unit of state.characters.filter((entry) => entry.stageThreeMinion && entry.alive)) {
      unit.currentHp = 0; unit.alive = false; unit.stageThreeDismissed = true;
      events.push({ type: "summon-dismissed", round: state.round, targetId: unit.id, summonerId: makima.id });
    }
  }
  for (const unit of state.characters.filter((entry) => entry.stageThreeMinion && !entry.alive && !entry.stageThreeDismissed)) {
    if (state.makima?.deadMinions.includes(unit.id)) continue;
    state.makima?.deadMinions.push(unit.id);
    if (makima?.alive) {
      makima.atk += 150;
      events.push({ type: "stage3-minion-death", round: state.round, targetId: unit.id,
        attackerId: makima.id, attackBonus: 150, currentAtk: makima.atk });
      if (state.makima.deadMinions.length === 4)
        events.push({ type: "stage3-minion-wipe", round: state.round, attackerId: makima.id });
      state.makima.nextBangRound = Math.min(state.makima.nextBangRound,
        state.round + Math.max(1, 5 - state.makima.deadMinions.length));
    }
  }
  if (makima?.alive && !state.makima.secondWave &&
      ["makima-bomb", "flamethrower-devil"].every((id) => state.makima.deadMinions.includes(id))) {
    state.makima.secondWave = true;
    summonMakimaMinion(state, "katana-devil", events);
    summonMakimaMinion(state, "quanxi", events);
  }
  for (const id of ["shin", "noi"]) {
    const unit = state.characters.find((entry) => entry.id === id);
    const partner = state.characters.find((entry) => entry.id === (id === "shin" ? "noi" : "shin"));
    if (unit && partner && !unit.alive && !unit.reviveUsed) {
      unit.reviveUsed = true;
      unit.reviveAtRound = state.round + 4;
      events.push({ type: "stage3-revive-pending", round: state.round, targetId: id, reviveAtRound: unit.reviveAtRound });
    }
  }
  syncShinNoiBereavement(state, events);
  return events;
}

function clearSkillBuffs(unit) {
  const cleared = [];
  for (const [field, counter] of [["jinchurikiAttackBonus", "atk"], ["nineTailsLowHpBonus", "atk"],
    ["nineTailsTeammateBonus", "atk"], ["dharmaAllyAttackBonus", "atk"],
    ["battleAttackBonus", "atk"], ["tangRepeatedWukongAtkBonus", "atk"]]) {
    if (unit[field] > 0) { unit[counter] -= unit[field]; cleared.push(field); unit[field] = 0; }
  }
  if (unit.defenseBuff) { unit.defenseBuff = 0; unit.defenseBuffUntilRound = -1; cleared.push("defenseBuff"); }
  if (unit.wukongDefenseBuff) { unit.wukongDefenseBuff = 0; unit.wukongDefenseBuffUntilRound = -1; cleared.push("wukongDefenseBuff"); }
  if (unit.shieldHp) { unit.shieldHp = 0; cleared.push("shieldHp"); }
  if (unit.oneEyeKingCritRateBonus > 0) {
    unit.critRateBonus = Math.max(unit.baseCritRateBonus ?? 0, unit.critRateBonus - unit.oneEyeKingCritRateBonus);
    unit.oneEyeKingCritRateBonus = 0;
    unit.oneEyeKingUntilRound = 0;
    cleared.push("oneEyeKingCritRateBonus", "oneEyeKingCritDamageBonus");
  }
  if ((unit.critRateBonus ?? 0) > (unit.baseCritRateBonus ?? 0)) {
    unit.critRateBonus = unit.baseCritRateBonus ?? 0; cleared.push("skillCritRateBonus");
  }
  if (unit.reactiveCritDamageBonus > 0) { unit.reactiveCritDamageBonus = 0; cleared.push("reactiveCritDamageBonus"); }
  if (unit.dodgeRateBonus !== unit.baseDodgeRateBonus) { unit.dodgeRateBonus = unit.baseDodgeRateBonus; cleared.push("skillDodgeBonus"); }
  unit.jinchurikiActive = false;
  unit.nineTailsLowHpActive = false;
  unit.reflectStartRound = 0; unit.reflectUntilRound = 0;
  unit.tauntRounds = [];
  return cleared;
}

export function stageThreeRoundStart(state, random = Math.random) {
  const events = [];
  const revived = [];
  for (const unit of state.characters.filter((entry) => ["shin", "noi"].includes(entry.id) && !entry.alive &&
      entry.reviveAtRound != null && entry.reviveAtRound <= state.round)) {
    unit.currentHp = Math.max(1, Math.floor(unit.maxHp * (unit.stageFourReviveRatio ?? .4)));
    unit.alive = true; unit.reviveAtRound = null;
    revived.push(unit);
  }
  if (revived.length) syncShinNoiBereavement(state, events);
  for (const unit of revived) {
    events.push({ type: "stage3-revive", round: state.round, targetId: unit.id,
      hpAfter: unit.currentHp, maxHp: unit.maxHp });
  }
  const makima = state.characters.find((unit) => unit.id === "makima" && unit.alive);
  if (!makima || !state.makima) return events;
  const controlled = state.characters.find((unit) => unit.id === state.makima.controlledId);
  if (controlled && (!controlled.alive || state.round >= state.makima.controlEndsAtRound)) {
    controlled.team = "ally";
    controlled.controlledByMakima = false;
    for (const summon of state.characters.filter((unit) => unit.summonerId === controlled.id)) {
      summon.team = "ally"; summon.controlledByMakima = false;
    }
    state.makima.controlledId = null;
    state.makima.controlEndsAtRound = null;
    events.push({ type: "stage3-control-end", round: state.round, targetId: controlled.id });
  } else if (state.round >= 2 && !state.makima.controlledOnce) {
    const partner = state.characters.find((unit) => unit.originalTeam === "ally" && unit.id !== state.playerId &&
      !unit.summonerId && unit.alive);
    if (partner && random() < .25) {
      partner.team = "enemy";
      partner.controlledByMakima = true;
      for (const summon of state.characters.filter((unit) => unit.summonerId === partner.id)) {
        summon.team = "enemy"; summon.controlledByMakima = true;
      }
      state.makima.controlledOnce = true;
      state.makima.controlledId = partner.id;
      state.makima.controlEndsAtRound = state.round + 2;
      events.push({ type: "stage3-control", round: state.round, attackerId: makima.id, targetId: partner.id });
    }
  }
  if (state.round >= 3 && (state.round - 3) % 4 === 0) {
    for (const unit of state.characters.filter((entry) => entry.originalTeam === "ally" && entry.alive)) {
      const cleared = clearSkillBuffs(unit);
      const buffState = Object.fromEntries(["atk", "def", "spd", "maxHp", "critRateBonus", "dodgeRateBonus",
        "reactiveCritDamageBonus", "oneEyeKingCritRateBonus", "oneEyeKingUntilRound", "shieldHp",
        "defenseBuff", "wukongDefenseBuff", "lifesteal", "damageReductionBonus",
        "battleAttackBonus", "jinchurikiActive", "nineTailsLowHpActive", "nineTailsLowHpBonus",
        "nineTailsTeammateBonus", "dharmaAllyAttackBonus", "tangRepeatedWukongAtkBonus"].map((key) => [key, unit[key] ?? 0]));
      events.push({ type: "stage3-buff-clear", round: state.round, attackerId: makima.id,
        targetId: unit.id, cleared, buffState });
    }
  }
  if (state.round >= state.makima.nextBangRound) {
    const target = chooseTarget(state, makima, random);
    state.makima.lastBangRound = state.round;
    state.makima.nextBangRound = state.round + Math.max(1, 5 - state.makima.deadMinions.length);
    if (target) {
      const baseDamage = Math.max(1, Math.floor(makima.atk * state.round / 10));
      let damage = calculateDamage({ atk: baseDamage }, { def: combatDefense(target, state.round) });
      damage = applyTojiExhaustion(target, applyNormalDamageReduction(target, damage));
      const absorbed = Math.min(damage, target.shieldHp ?? 0);
      target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - absorbed);
      const before = target.currentHp;
      applyTrialDamage(state, target, damage - absorbed);
      const died = handleDeath(target);
      events.push({ type: "attack", attackerId: makima.id, attackerTeam: makima.team, targetId: target.id,
        round: state.round, skillId: "makima-bang", skillName: "砰！", skilled: true, attackKind: "skill", attackType: "ranged",
        damage: before - target.currentHp, actualDamage: before - target.currentHp, targetHp: target.currentHp,
        targetMaxHp: target.maxHp, targetDied: died, attackerHp: makima.currentHp,
        deadMinions: state.makima.deadMinions.length, bangBaseDamage: baseDamage, nextBangRound: state.makima.nextBangRound });
      resolveStageThreeDeaths(state, events);
    }
  }
  return events;
}

export function summonAtRoundStart(state) {
  const summonedEvents = [];
  for (const summoner of [...state.characters]) {
    const passive = summoner.summonPassive;
    if (!summoner.alive || !passive?.unit || state.round < passive.firstRound
      || (state.round - passive.firstRound) % passive.everyRounds !== 0
      || summoner.lastSummonedRound === state.round) continue;
    const unit = passive.unit;
    const summoned = {
      ...unit, id: `${summoner.id}-summon-${state.round}`, name: unit.name,
      maxHp: unit.maxHp ?? unit.hp, currentHp: unit.maxHp ?? unit.hp,
      alive: true, team: summoner.team, originalTeam: summoner.team, row: "front", position: "front",
      skill: unit.skill ? { ...unit.skill } : null,
    };
    const fallingDevil = state.characters.find((entry) => entry.id === "falling-devil" && entry.alive);
    if (fallingDevil && summoned.team === "ally") attachGravityHealing(state, summoned, fallingDevil);
    summoner.lastSummonedRound = state.round;
    state.characters.push(summoned);
    summonedEvents.push({ type: "summon", round: state.round, summonerId: summoner.id,
      passiveName: passive.name, character: { ...summoned } });
  }
  if (!state.forcedOutcome && state.characters.some((unit) => unit.id === "dina") &&
    state.characters.filter((unit) => unit.id.startsWith("dina-summon-") && unit.alive && unit.currentHp > 0).length >= 4) {
    state.forcedOutcome = "defeat";
    summonedEvents.push({ type: "giant-overrun", round: state.round, text: "你被巨人淹没了...." });
  }
  return summonedEvents;
}

// Periodic passives use the global round counter, independent of SPD and action order.
// True damage follows C0 precedence: no DEF, dodge, crit, or normal damage modifiers.
export function triggerSteamWaveAtRoundStart(state) {
  const giant = state.characters.find((character) => character.periodicPassive?.id === "colossal-steam-wave");
  const passive = giant?.periodicPassive;
  if (!giant?.alive || giant.currentHp <= 0 || !passive || state.round < 1
    || state.round % passive.everyRounds !== 0 || giant.lastSteamRound === state.round) return null;
  giant.lastSteamRound = state.round;
  const targets = state.characters.filter((character) => character.alive && character.currentHp > 0 &&
    (character.team === "ally" || character.id === "armored-titan"));
  const hits = [];
  for (const target of targets) {
    const hpBefore = target.currentHp;
    const damage = target.id === "armored-titan" ? passive.armoredDamage : passive.allyDamage;
    target.currentHp = Math.max(0, hpBefore - damage);
    const actualDamage = hpBefore - target.currentHp;
    accumulateBombDamage(state, target.id, actualDamage);
    const targetDied = handleDeath(target);
    if (targetDied) state.bombs = state.bombs.filter((bomb) => bomb.targetId !== target.id);
    hits.push({ targetId: target.id, damage, actualDamage, hpBefore, hpAfter: target.currentHp, targetDied });
  }
  return { type: "steam-wave", skillId: passive.id, skillName: passive.name, attackerId: giant.id,
    round: state.round, trueDamage: true, hits };
}

export function expireArmoredShieldAtRoundEnd(state) {
  const armored = state.characters.find((character) => character.id === "armored-titan");
  if (!armored?.alive || armored.armorReductionUntilRound == null || armored.armorReductionUntilRound > state.round) return null;
  armored.armorReductionStartRound = null;
  armored.armorReductionUntilRound = null;
  return { type: "armor-shield-expired", targetId: armored.id, round: state.round };
}

export function changeBorosPhase(state, character) {
  if (!character.phaseSkills || character.currentHp <= 0) return null;
  const next = character.currentHp <= 1600 ? 3 : character.currentHp <= 4000 ? 2 : 1;
  if (next <= character.borosPhase) return null;
  character.borosPhase = next;
  character.borosEnteredRound = state.round;
  if (next === 3) {
    character.atk += 80;
    character.def -= 40;
    character.spd += 100;
    character.lifesteal = (character.lifesteal ?? 0) + .10;
  }
  return { phase: next, atk: character.atk, def: character.def, spd: character.spd, lifesteal: character.lifesteal ?? 0 };
}

function accumulateBombDamage(state, targetId, actualDamage) {
  if (actualDamage <= 0) return;
  for (const bomb of state.bombs ?? []) if (bomb.targetId === targetId) bomb.accumulatedDamage += actualDamage;
}

function attachBomb(state, attacker, target) {
  state.bombs ??= [];
  state.nextBombId ??= 1;
  const bomb = { id: `bomb-${state.nextBombId++}`, attackerId: attacker.id, targetId: target.id,
    attachedRound: state.round, dueRound: state.round + 3, accumulatedDamage: 0 };
  state.bombs.push(bomb);
  return { id: bomb.id, targetId: target.id, attachedRound: bomb.attachedRound, dueRound: bomb.dueRound };
}

export function detonateDueBombs(state) {
  const events = [];
  // Stable order also applies when Bites the Dust makes several bombs due together.
  const due = state.bombs.filter((bomb) => bomb.dueRound <= state.round)
    .sort((a, b) => a.attachedRound - b.attachedRound || Number(a.id.slice(5)) - Number(b.id.slice(5)));
  for (const bomb of due) {
    if (!state.bombs.includes(bomb)) continue;
    state.bombs.splice(state.bombs.indexOf(bomb), 1);
    const primary = state.characters.find((entry) => entry.id === bomb.targetId);
    if (!primary?.alive || primary.currentHp <= 0) continue;
    const targets = state.characters.filter((entry) => entry.team === primary.team && entry.alive && entry.currentHp > 0);
    for (const target of targets) {
      const hpBefore = target.currentHp;
      const defense = combatDefense(target, state.round);
      const damage = bomb.accumulatedDamage > 0
        ? applyNormalDamageReduction(target, calculateDamage({ atk: bomb.accumulatedDamage }, { def: defense * .3 })) : 0;
      target.currentHp = Math.max(0, hpBefore - damage);
      const actualDamage = hpBefore - target.currentHp;
      const died = handleDeath(target);
      if (died) state.bombs = state.bombs.filter((entry) => entry.targetId !== target.id);
      events.push({ type: "bomb-explode", round: state.round, bombId: bomb.id, targetId: target.id,
        damage, accumulatedDamage: bomb.accumulatedDamage, actualDamage, hpBefore, hpAfter: target.currentHp, targetDied: died });
    }
  }
  return events;
}

export function resolveBitesDust(state, attacker) {
  attacker.bitesDustNextAvailableRound = state.round + 6;
  const snapshot = attacker.hpSnapshots.find((entry) => entry.round === state.round - 2);
  const hpBefore = attacker.currentHp;
  attacker.currentHp = Math.max(0, Math.min(attacker.maxHp, snapshot?.hp ?? attacker.currentHp));
  const died = handleDeath(attacker);
  for (const bomb of state.bombs) bomb.dueRound -= 1;
  return [{ type: "bites-dust", round: state.round, attackerId: attacker.id, skillName: "败者食尘",
    hpBefore, hpAfter: attacker.currentHp, snapshotRound: snapshot?.round ?? null,
    fallback: !snapshot, targetDied: died, bombsAdvanced: state.bombs.length }, ...detonateDueBombs(state)];
}

export function executeAttack(state, attacker, target, random = Math.random, attackOptions = {}) {
  if (attacker.passiveSkillId === "naruto-nine-tails-bond") syncNineTailsPassive(attacker, state);
  if (!attacker?.alive || attacker.currentHp <= 0 || !target?.alive || target.currentHp <= 0) return null;
  let elitePassiveTriggered = null;
  if (attacker.elitePassiveId === "mahito-domain" && !attacker.elitePassiveActive && attacker.currentHp < attacker.maxHp * 0.5) {
    attacker.elitePassiveActive = true;
    attacker.elitePassiveLastRound = state.round ?? 1;
    attacker.atk += MAHITO_ATTACK_BONUS;
    elitePassiveTriggered = { skillId: "mahito-domain", skillName: "自闭圆顿裹", attackBonus: MAHITO_ATTACK_BONUS, effectiveAtk: attacker.atk, round: state.round ?? 1 };
  }
  let jinchurikiTriggered = null;
  const attackerRun = attacker.apocalypseSwordOnly ? null
    : state.runCharacterStates?.[attacker.id] ?? (attacker.id === state.playerId ? state.runCharacterState : null);
  const targetRun = target.apocalypseSwordOnly ? null
    : state.runCharacterStates?.[target.id] ?? (target.id === state.playerId ? state.runCharacterState : null);
  const jinchurikiLevel = attacker.passiveLevel ?? attackerRun?.passiveLevel ?? 1;
  const isJinchuriki = (attacker.passiveSkillId ?? attackerRun?.passiveSkillId) === "jinchuriki";
  if (isJinchuriki && jinchurikiLevel >= 2) {
    const belowHalf = attacker.currentHp < attacker.maxHp * .5;
    if (belowHalf && !attacker.jinchurikiActive) {
      const originalAtk = attacker.atk;
      attacker.jinchurikiAttackBonus = Math.floor(originalAtk * SKILL_DATA.jinchuriki.levels[2].attackBonus);
      attacker.atk += attacker.jinchurikiAttackBonus;
      attacker.jinchurikiActive = true;
      jinchurikiTriggered = { skillId: "jinchuriki", skillName: "人柱力", originalAtk, effectiveAtk: attacker.atk,
        attackBonus: SKILL_DATA.jinchuriki.levels[2].attackBonus };
    } else if (!belowHalf && attacker.jinchurikiActive) {
      attacker.atk -= attacker.jinchurikiAttackBonus;
      attacker.jinchurikiAttackBonus = 0;
      attacker.jinchurikiActive = false;
    }
  } else if (attackerRun && state.battleId && !attacker.jinchurikiTriggered) {
    const passive = evaluatePassive(effectivePassiveState(state, attackerRun), "before_attack", { battleId: state.battleId, currentHp: attacker.currentHp, maxHp: attacker.maxHp });
    if (passive?.skillId === "jinchuriki") {
      const originalAtk = attacker.atk;
      attacker.atk = passive.rounding === "floor" ? Math.floor(originalAtk * (1 + passive.attackBonus)) : originalAtk * (1 + passive.attackBonus);
      attacker.jinchurikiAttackBonus = attacker.atk - originalAtk;
      attacker.jinchurikiTriggered = true;
      jinchurikiTriggered = { ...passive, originalAtk, effectiveAtk: attacker.atk };
    }
  }
  const skill = Object.hasOwn(attackOptions, "skill") ? attackOptions.skill : triggeredSkill(attacker, random, state.round);
  if (attacker.id === "eren" && attacker.evolutionPhase === 2 && skill?.id === "eren-warhammer")
    attacker.warhammerVulnerableUntilRound = state.round + 1;
  const isNormalAttack = !skill || skill.normalAttack;
  const deepSeaDefenseGain = attacker.normalPassiveId === "deep_sea_king" && isNormalAttack ? 5 : 0;
  if (attacker.normalPassiveId === "jack" && isNormalAttack)
    attacker.normalPassiveAttackCount = (attacker.normalPassiveAttackCount ?? 0) + 1;
  const edwardTrueDamage = attacker.normalPassiveId === "jack" && isNormalAttack && attacker.normalPassiveAttackCount % 3 === 0;
  if (skill?.effectType === "next-round-reduction") {
    const activeNow = attacker.armorReductionStartRound != null && attacker.armorReductionStartRound <= state.round
      && attacker.armorReductionUntilRound >= state.round;
    attacker.armorReductionStartRound = activeNow ? attacker.armorReductionStartRound : state.round + 1;
    attacker.armorReductionUntilRound = Math.max(attacker.armorReductionUntilRound ?? 0, state.round + 1);
    return { type: "skill", attackerId: attacker.id, targetId: attacker.id, skillId: skill.id,
      skillName: skill.name, skillLevel: skill.level, effectType: skill.effectType,
      reduction: skill.reduction, effectiveFromRound: attacker.armorReductionStartRound,
      effectiveUntilRound: attacker.armorReductionUntilRound };
  }
  if (skill?.effectType === "buff") {
    const duration = Math.max(1, Math.floor(skill.durationTurns ?? 1));
    attacker.defenseBuff = Math.max(attacker.defenseBuff ?? 0, skill.defenseBonus ?? 0);
    attacker.defenseBuffUntilRound = (state.round ?? 1) + duration - 1;
    return {
      type: "skill", attackerId: attacker.id, skillName: skill.name, skillId: skill.id,
      skillLevel: skill.level, effectType: "buff", defenseBonus: skill.defenseBonus ?? 0,
      targetId: attacker.id, targetHp: attacker.currentHp, targetMaxHp: attacker.maxHp,
    };
  }
  if (skill?.id === "eren-hardening") {
    attacker.hardeningCasts += 1;
    const heal = attacker.hardeningCasts % skill.healEveryCasts === 0 && !actionHealingBlocked(attacker, state.round)
      ? applyBattleHeal(attacker, attacker.maxHp * skill.healMaxHpRatio) : 0;
    const applied = attacker.hardeningStacks < skill.maxDefenseStacks ? skill.defenseBonus : 0;
    if (applied) {
      attacker.defenseBuff = (attacker.defenseBuff ?? 0) + applied;
      attacker.defenseBuffUntilRound = Infinity;
      attacker.hardeningStacks += 1;
    }
    attacker.reflectStartRound = state.round + 1;
    attacker.reflectUntilRound = state.round + skill.reflectTurns;
    attacker.reflectMultiplier = skill.reflectMultiplier;
    if (skill.taunt) attacker.tauntRounds.push(state.round + 1, state.round + 2);
    return { type: "skill", attackerId: attacker.id, targetId: attacker.id, skillId: skill.id,
      skillName: skill.name, skillLevel: skill.level, effectType: "hardening",
      defenseBonus: applied, defenseStacks: attacker.hardeningStacks, healedAmount: heal, hardeningCasts: attacker.hardeningCasts,
      reflectUntilRound: attacker.reflectUntilRound, targetHp: attacker.currentHp, targetMaxHp: attacker.maxHp };
  }
  const defenseBonusApplied = skill?.defenseBonus && skill.stackDefenseBonus
    && (attacker.freeWillDefenseStacks ?? 0) < (skill.maxDefenseStacks ?? Infinity) ? skill.defenseBonus : 0;
  if (defenseBonusApplied) {
    attacker.defenseBuff = (attacker.defenseBuff ?? 0) + skill.defenseBonus;
    attacker.defenseBuffUntilRound = skill.defenseDuration === "battle" ? Number.POSITIVE_INFINITY : (state.round ?? 1);
    if (skill.id === "eren-free-will") attacker.freeWillDefenseStacks = (attacker.freeWillDefenseStacks ?? 0) + 1;
  }
  let healedAmount = 0;
  if (skill?.id === "eren-free-will") {
    attacker.freeWillTriggers = (attacker.freeWillTriggers ?? 0) + 1;
    if (!actionHealingBlocked(attacker, state.round) && attacker.freeWillTriggers % skill.healEveryTriggers === 0) {
      const requested = Math.floor(attacker.maxHp * skill.healMaxHpFraction);
      healedAmount = applyBattleHeal(attacker, requested);
    }
  }
  if (skill?.tauntNextRound) {
    attacker.tauntRounds ??= [];
    if (!attacker.tauntRounds.includes((state.round ?? 0) + 1)) attacker.tauntRounds.push((state.round ?? 0) + 1);
  }
  const shieldsGranted = [];
  if (skill?.teamShield) for (const ally of state.characters.filter((unit) => unit.team === attacker.team && unit.alive && unit.currentHp > 0)) {
    const previous = ally.shieldHp ?? 0;
    ally.shieldHp = Math.max(previous, skill.teamShield);
    shieldsGranted.push({ targetId: ally.id, amount: ally.shieldHp - previous, total: ally.shieldHp, cap: skill.teamShield });
  }
  const directDamageSkill = skill && !skill.normalAttack && (skill.effectType ?? "damage") === "damage";
  const dodgeChance = directDamageSkill ? getSkillDodgeChance(target) : getDodgeChance(target);
  const dodged = !(attacker.unavoidableAttack || skill?.unavoidable) && random() < dodgeChance;
  const targetHpBefore = target.currentHp;
  const critChance = skill?.guaranteedCritBelowHpRatio != null && targetHpBefore < target.maxHp * skill.guaranteedCritBelowHpRatio
    ? 1 : getCritChance(attacker);
  const critical = !dodged && random() < critChance;
  const formula = skill?.multiplierFormula;
  const currentAtk = combatAttack(attacker);
  const currentDef = combatDefense(attacker, state.round ?? 1);
  const skillMultiplier = !skill ? 1 : formula
    ? (formula.base ?? 0) + (formula.stat === "atk" ? currentAtk : attacker[formula.stat] ?? 0) * (formula.coefficient ?? 0)
    : skill.multiplier ?? 1;
  let skillAttackPower = skill?.attackFormula === "atk_plus_current_def"
    ? currentAtk + currentDef
    : skill?.attackFormula === "scaled_atk_def"
      ? currentAtk * 1.2 + currentDef * .5
    : skill?.attackFormula === "atk_plus_scaled_def"
      ? currentAtk + currentDef * skill.defenseScale
    : skill?.attackFormula === "scaled_def"
      ? currentDef * skill.defenseScale
    : skill?.attackFormula === "atk_plus_spd" ? currentAtk + attacker.spd
    : skill?.attackFormula === "atk_plus_scaled_spd" ? currentAtk + attacker.spd * 1.3
    : skill?.attackFormula === "atk_plus_current_hp_fraction" ? currentAtk + Math.floor(attacker.currentHp * skill.hpFraction) : currentAtk;
  if (attacker.normalPassiveId === "lubu" && state.round === 1 && isNormalAttack) skillAttackPower *= 2;
  if (attacker.stageThreeKind === "quanxi") skillAttackPower += Math.floor((target.maxHp - target.currentHp) * .5);
  const armamentTrueDamage = isNormalAttack && attacker.extraPassiveSkillIds?.includes("armament-haki");
  const sealedHeadTrueDamage = Boolean(attacker.sealedHeadFirstAttackAvailable);
  if (sealedHeadTrueDamage) attacker.sealedHeadFirstAttackAvailable = false;
  const targetEffectiveDef = edwardTrueDamage || attacker.hakariTrueDamage || sealedHeadTrueDamage ? 0 : combatDefense(target, state.round ?? 1);
  const guyDefenseIgnore = attacker.id === "might-guy" && attacker.spd >= 800 ? .2 : 0;
  if (guyDefenseIgnore) skillAttackPower += attacker.spd * .5;
  const ignoredDef = skill?.ignoreDefenseFromOwnDef
    ? Math.floor((attacker.entryDef ?? attacker.def) * skill.ignoreDefenseFromOwnDef) : 0;
  const critMultiplier = (attacker.critMultiplier ?? COMBAT_RULES.critMultiplier)
    + (attacker.quinqueCrit && attacker.currentHp < attacker.maxHp * .6 ? (attacker.quinqueGuard ? .4 : .2) : 0)
    + (attacker.passiveSkillId === "kaneki-one-eye" && attacker.passiveLevel >= 2 ? SKILL_DATA["kaneki-one-eye"].levels[2].critDamageBonus : 0)
    + (attacker.passiveSkillId === "kaneki-one-eye-king" && state.round <= attacker.oneEyeKingUntilRound ? .4 : 0)
    + (attacker.reactiveCritDamageBonus ?? 0);
  const sukunaInDomain = sukunaDomainActive(state, attacker);
  const sukunaDomainAttack = skill?.id === "sukuna-open" && sukunaInDomain;
  let damage = dodged ? 0 : sukunaDomainAttack ? Math.floor(currentAtk * skillMultiplier)
    : calculateDamage({ ...attacker, atk: skillAttackPower },
    { ...target, def: skill?.ignoreDefenseFromOwnDef ? Math.max(0, targetEffectiveDef - ignoredDef)
      : targetEffectiveDef * (1 - (attacker.stageThreeKind === "arima" && (attacker.arimaHits?.[target.id] ?? 0) >= 3 ? .8
        : Math.max(guyDefenseIgnore, skill?.ignoreDefenseFraction ?? 0))) },
    skillMultiplier * (critical ? critMultiplier : 1));
  if (damage > 0 && sukunaInDomain && attacker.team !== target.team && hasActiveDebuff(state, target))
    damage = Math.floor(damage * SKILL_DATA["sukuna-hidden-passive"].levels[1].domainDebuffDamageMultiplier);
  if (attacker.id === "gojo" && target.id === "sukuna") damage *= 2;
  if (target.id === "mahoraga" && skill) damage = Math.floor(damage * (1 - .1 * (target.mahoragaAdaptation?.[attacker.id] ?? 0)));
  if (sukunaDomainActive(state, target)) damage = 0;
  if (attackOptions.borosSecondary) damage = Math.floor(damage * .4);
  if (target.passiveSkillId === "gojo-infinity" && isNormalAttack) damage = Math.floor(damage * .4);
  if (damage > 0 && (target.gojoVulnerableUntilRound ?? 0) > 0 &&
      target.gojoVulnerableUntilRound >= state.round)
    damage = Math.floor(damage * 1.15);
  if (damage > 0 && attacker.stageFourVariant && ["mahito", "falling-devil", "aging-devil"].includes(attacker.id) &&
      (attacker.id === "mahito" ? target.sukunaFingerCount : target.gunFragmentCount))
    damage = Math.floor(damage * 1.2);
  if (damage > 0 && Number.isInteger(attacker.weaknessRound) && attacker.weaknessRound === state.round)
    damage = Math.max(1, Math.floor(damage * .5));
  if (!dodged && attacker.damageDealtMultiplier > 1) damage = Math.floor(damage * attacker.damageDealtMultiplier);
  let passiveTriggered = null;
  if (!dodged && state.battleId) {
    if (attackerRun) {
      const passive = evaluatePassive(effectivePassiveState(state, attackerRun), "before_attack", { battleId: state.battleId, damage });
      if (passive) damage = Math.max(1, passive.finalDamage ?? damage);
    }
    if (targetRun) {
      passiveTriggered = evaluatePassive(effectivePassiveState(state, targetRun), "before_damage", { battleId: state.battleId, damage });
      if (passiveTriggered) damage = passiveTriggered.damageImmune ? 0 : Math.max(1, passiveTriggered.finalDamage ?? damage);
    }
  }
  if (!dodged && Number.isFinite(target.damageTakenMultiplier) && target.damageTakenMultiplier !== 1) damage = Math.floor(damage * target.damageTakenMultiplier);
  if (damage > 0 && !dodged && target.bulletHoleStacks > 0) damage = Math.max(1, Math.floor(damage * (1 + target.bulletHoleStacks * .1)));
  if (damage > 0 && target.borosPhase === 1) damage = Math.max(1, Math.floor(damage * .9));
  if (damage > 0 && target.id === "tang" && !target.apocalypseSwordOnly && state.characters.some((unit) => unit.summonerId === "tang" && unit.alive && unit.currentHp > 0))
    damage = Math.max(1, Math.floor(damage * .8));
  if (damage > 0 && target.tangSummonKind === "wukong" && target.wukongReductionRound === state.round)
    damage = Math.max(1, Math.floor(damage * (1 - SKILL_DATA["wukong-fate"].levels[1].damageResistance)));
  const armorReductionApplied = damage > 0 && target.id === "armored-titan"
    && target.armorReductionStartRound != null && state.round >= target.armorReductionStartRound
    && state.round <= target.armorReductionUntilRound;
  if (armorReductionApplied) damage = Math.max(1, Math.floor(damage * (1 - (target.stageFourArmorReduction ?? SKILL_DATA["reiner-sat-down"].levels[1].reduction))));
  damage = applyNormalDamageReduction(target, damage);
  damage = applyTojiExhaustion(target, damage);
  const attackGuard = !dodged && damage > 0 && target.stageThreeKind === "arima" && random() < .5;
  if (attackGuard) damage = Math.max(1, Math.floor(damage * .5));
  const quinqueGuardTriggered = (target.pathsImmuneRemaining ?? 0) <= 0 && consumeQuinqueGuard(target, damage, random);
  if (quinqueGuardTriggered) damage = Math.floor(damage * (target.quinqueCrit ? .1 : .3));
  const yoruCounterTriggered = target.id === YORU.id && attacker.team !== target.team &&
    !dodged && damage > 0 && random() < .6;
  const yoruCounterPreventedDamage = yoruCounterTriggered ? damage - Math.floor(damage * .4) : 0;
  if (yoruCounterTriggered) damage -= yoruCounterPreventedDamage;
  const shieldAbsorbed = Math.min(damage, target.shieldHp ?? 0);
  target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - shieldAbsorbed);
  damage -= shieldAbsorbed;
  const trialDamage = applyTrialDamage(state, target, damage, "attack", true);
  if (trialDamage.makimaImmune || trialDamage.odinImmune || trialDamage.delayedDamage || trialDamage.heraclesHitsRemaining != null ||
      trialDamage.pathsImmune || trialDamage.cloneSpent || trialDamage.damageAdjusted) damage = trialDamage.dealt;
  const actualDamage = trialDamage.emergencyHeal || trialDamage.nightGuyTriggered ? trialDamage.dealt : targetHpBefore - target.currentHp;
  if (canReceiveDebuff(target) && attacker.id === "bomb-demon" && attacker.stageFourVariant && !dodged && target.alive)
    target.stageFourHealReduced = true;
  if (canReceiveDebuff(target) && skill?.id === "gojo-hollow" && !dodged && target.alive && target.currentHp > 0)
    target.gojoVulnerableUntilRound = state.round + (skill.vulnerabilityRounds ?? 1);
  let summonerHealedAmount = 0;
  const summoner = attacker.summonerId && state.characters.find((unit) => unit.id === attacker.summonerId);
  if (summoner?.alive && !actionHealingBlocked(summoner, state.round) && summoner.passiveSkillId === "tang-flesh" && (summoner.passiveLevel ?? 1) >= 2 && damage > 0) {
    summonerHealedAmount = applyBattleHeal(summoner, actualDamage * SKILL_DATA["tang-flesh"].levels[2].summonHealRatio);
  }
  accumulateBombDamage(state, target.id, actualDamage);
  const oneEyeTriggered = damage > 0 && actualDamage > 0 && critical &&
    ["kaneki-one-eye", "kaneki-one-eye-king"].includes(attacker.passiveSkillId);
  let oneEyeHealedAmount = 0;
  if (oneEyeTriggered && !actionHealingBlocked(attacker, state.round, true)) {
    const ratio = attacker.passiveSkillId === "kaneki-one-eye-king" ? .3
      : SKILL_DATA["kaneki-one-eye"].levels[attacker.passiveLevel ?? 1].healFromCalculatedDamage;
    oneEyeHealedAmount = applyBattleHeal(attacker, (attacker.passiveSkillId === "kaneki-one-eye-king" ? actualDamage : damage) * ratio * actionLifestealRatio(attacker, state.round));
    healedAmount += oneEyeHealedAmount;
  }
  let damageSkillTriggered = null;
  const reactiveSkill = target.skills?.find((entry) => ["kaneki-1000-7", "kaneki-2000-14"].includes(entry.id))
    ?? (target.skill?.id === "kaneki-1000-7" ? target.skill : null);
  if (actualDamage > 0 && reactiveSkill) {
    target.damageTakenHits = (target.damageTakenHits ?? 0) + 1;
    if (target.damageTakenHits % reactiveSkill.hitsPerTrigger === 0) {
      target.battleAttackBonus = (target.battleAttackBonus ?? 0) + (reactiveSkill.attackBonus ?? 0);
      target.atk += reactiveSkill.attackBonus ?? 0;
      target.spd += reactiveSkill.speedBonus ?? 0;
      damageSkillTriggered = {
        skillId: reactiveSkill.id, skillName: reactiveSkill.name, hits: target.damageTakenHits,
        attackGain: reactiveSkill.attackBonus ?? 0, speedGain: reactiveSkill.speedBonus ?? 0,
        effectiveAtk: target.atk, effectiveSpd: target.spd,
      };
    }
  }
  let died = !dodged && handleDeath(target);
  if (target.founderGrab && !dodged) target.founderGrab.hits += 1;
  if (target.id === "mahoraga" && actualDamage > 0 && skill && !died) {
    target.mahoragaAdaptation ??= Object.create(null);
    target.mahoragaAdaptation[attacker.id] = Math.min(5, (target.mahoragaAdaptation[attacker.id] ?? 0) + 1);
  }
  let blackFlash = false;
  if (attacker.id === "sukuna" && isNormalAttack) {
    attacker.sukunaNormals = (attacker.sukunaNormals ?? 0) + 1;
    blackFlash = attacker.sukunaNormals % 2 === 0 && !dodged && !sukunaDomainActive(state, target);
    if (blackFlash && canReceiveDebuff(target)) target.blackFlashHits = (target.blackFlashHits ?? 0) + 1;
  }
  if (attacker.id === "sukuna" && actualDamage > 0) {
    if (blackFlash) healedAmount += applyBattleHeal(attacker, actualDamage * .4);
    const mahoraga = state.characters.find((unit) => unit.id === "mahoraga" && livingUnit(unit));
    if (mahoraga) {
      const healed = applyBattleHeal(mahoraga, actualDamage * .1);
      if (healed) (state.mahoragaHeals ??= []).push(mahoraga);
    }
  }
  const bulletHoleStacks = attacker.id === GUN_DEVIL.id && isNormalAttack && !dodged && !died
    ? (target.bulletHoleStacks = (target.bulletHoleStacks ?? 0) + 1) : null;
  const burnStacksBefore = target.burnStacks ?? 0;
  if (skill?.id === "sukuna-open" && !dodged && !died)
    addTimedStacks(state, target, "burn", sukunaDomainAttack ? 3 : 1);
  const bleedStacksBefore = target.bleedStacks ?? 0;
  if (attacker.id === "gun-devil-ally" && isNormalAttack && !dodged && !died && target.team !== attacker.team) {
    applyBleed(state, attacker, target, 1, "gun-devil-ally");
  }
  if (canReceiveDebuff(target) && actualDamage > 0 && attacker.trialPassive === "jogo" && target.team !== attacker.team)
    addTimedStacks(state, target, "burn", 5);
  if (actualDamage > 0 && attacker.oniHammer && target.team !== attacker.team) applyBleed(state, attacker, target, 1, "oni-hammer");
  if (canReceiveDebuff(target) && !dodged && !died && attacker.id === "might-guy" && attacker.nightGuyActive && target.team !== attacker.team) {
    addTimedStacks(state, target, "burn", 1, "night-guy");
  }
  if (actualDamage > 0 && attacker.trialPassive === "heracles" && !skill && target.team !== attacker.team)
    applyBleed(state, attacker, target, 1, "heracles");
  if (canReceiveDebuff(target) && actualDamage > 0 && attacker.stageThreeKind === "burn") {
    addTimedStacks(state, target, "burn", 1);
    target.stageThreeDot = true;
  }
  if (canReceiveDebuff(target) && actualDamage > 0 && !died && attacker.id === "gold-king")
    addTimedStacks(state, target, "burn", 1);
  if (actualDamage > 0 && attacker.stageThreeKind === "bleed" && canReceiveDebuff(target)) {
    applyBleed(state, attacker, target, 1, "stage-three");
    target.stageThreeDot = true;
  }
  if (actualDamage > 0 && attacker.stageThreeKind === "arima") {
    attacker.arimaHits ??= {};
    attacker.arimaHits[target.id] = (attacker.arimaHits[target.id] ?? 0) + 1;
  }
  const arimaHitCount = attacker.stageThreeKind === "arima" ? attacker.arimaHits?.[target.id] ?? 0 : null;
  const arimaWeaknessRevealed = actualDamage > 0 && arimaHitCount === 3 && target.alive;
  const arimaCritAwakened = target.stageThreeKind === "arima" && target.alive
    && targetHpBefore >= target.maxHp * .6 && target.currentHp < target.maxHp * .6;
  const medusaStun = canReceiveDebuff(target) && actualDamage > 0 && !died && attacker.normalPassiveId === "medusa" && random() < .2;
  const byakuganSilence = canReceiveDebuff(target) && actualDamage > 0 && !died && isNormalAttack && attacker.extraPassiveSkillIds?.includes("byakugan") && random() < .1;
  if (byakuganSilence) target.silencedThroughRound = Math.max(target.silencedThroughRound ?? 0, state.round + 1);
  const silverStun = canReceiveDebuff(target) && actualDamage > 0 && !died && attacker.id === "silver-king" && random() < .2;
  const shijiSilence = canReceiveDebuff(target) && actualDamage > 0 && !died && attacker.normalPassiveId === "shiji" && random() < .4;
  if (canReceiveDebuff(target) && actualDamage > 0 && skill?.id === "arima-pierce")
    target.silencedThroughRound = Math.max(target.silencedThroughRound ?? 0, state.round + skill.silenceRounds - 1);
  else if (shijiSilence) target.silencedThroughRound = state.round + 1;
  if (canReceiveDebuff(target) && (actualDamage > 0 && skill?.id === "odin-gungnir" && target.team !== attacker.team || medusaStun || silverStun))
    target.stunNextAction = true;
  const scorpionHeals = healScorpionAllies(state, target, actualDamage);
  if (canReceiveDebuff(target) && skill?.id === "gilgamesh-enuma-elish" && attackOptions.gilgameshCast === 1 && !dodged && actualDamage > 0 && !died)
    target.weaknessRound = state.round + 1;
  const phaseChange = !died ? changeBorosPhase(state, target) : null;
  if (died && state.bombs) state.bombs = state.bombs.filter((bomb) => bomb.targetId !== target.id);
  const bombAttached = canReceiveDebuff(target) && actualDamage > 0 && !died && attacker.elitePassiveId === "killer-queen"
    ? attachBomb(state, attacker, target) : null;
  const defenseFloor = Number.isFinite(skill?.defenseFloor) ? skill.defenseFloor : 0;
  const nextDefense = canReceiveDebuff(target) && !dodged && !died && (skill?.defenseReduction ?? 0) > 0
    ? Math.max(defenseFloor, target.def - skill.defenseReduction)
    : target.def;
  const defenseReduced = target.def - nextDefense;
  if (defenseReduced > 0) target.def = nextDefense;
  let extraTrueDamage = null;
  if (armamentTrueDamage && actualDamage > 0 && target.alive) {
    const requested = Math.floor(actualDamage * .1);
    const hpBefore = target.currentHp;
    const absorbed = Math.min(requested, target.shieldHp ?? 0);
    target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - absorbed);
    const trialExtra = applyTrialDamage(state, target, requested - absorbed, "attached");
    const actual = hpBefore - target.currentHp;
    accumulateBombDamage(state, target.id, actual);
    extraTrueDamage = { requested, actualDamage: actual, shieldAbsorbed: absorbed, hpBefore,
      hpAfter: target.currentHp, targetDied: handleDeath(target), trialDamage: trialExtra,
      scorpionHeals: healScorpionAllies(state, target, actual) };
    if (extraTrueDamage.targetDied) { died = true; state.bombs = state.bombs?.filter((bomb) => bomb.targetId !== target.id); }
  }
  if (skill?.id === "eren-free-will" && skill.extraTrueDamageEvery && attacker.freeWillTriggers % skill.extraTrueDamageEvery === 0 && target.alive) {
    const requested = Math.max(0, Math.floor(currentDef * skill.extraTrueDamageDefRatio));
    const hpBefore = target.currentHp;
    const exhaustedDamage = applyTojiExhaustion(target, requested);
    const absorbed = Math.min(exhaustedDamage, target.shieldHp ?? 0);
    target.shieldHp -= absorbed;
    const trialExtra = applyTrialDamage(state, target, exhaustedDamage - absorbed, "attached");
    const actual = hpBefore - target.currentHp;
    accumulateBombDamage(state, target.id, actual);
    extraTrueDamage = { requested, actualDamage: actual, shieldAbsorbed: absorbed, hpBefore,
      hpAfter: target.currentHp, targetDied: handleDeath(target), trialDamage: trialExtra,
      scorpionHeals: healScorpionAllies(state, target, actual) };
    if (extraTrueDamage.targetDied) { died = true; state.bombs = state.bombs.filter((bomb) => bomb.targetId !== target.id); }
  }
  const predatorKillBonus = ["kaneki-predator", "kaneki-glutton"].includes(skill?.id) && skill.killMaxHpBonus && !dodged && target.currentHp <= 0
    ? skill.killMaxHpBonus : 0;
  if (predatorKillBonus) {
    attacker.maxHp += predatorKillBonus;
    if (attackerRun) attackerRun.maxHp += predatorKillBonus;
  }
  let oneEyeKingAttackBonus = 0;
  if (died && attacker.passiveSkillId === "kaneki-one-eye-king" && state.round <= attacker.oneEyeKingUntilRound) {
    oneEyeKingAttackBonus = 10;
    attacker.atk += oneEyeKingAttackBonus;
    if (attackerRun) attackerRun.atk += oneEyeKingAttackBonus;
  }
  const evolutionHeals = healTangCompassionFromDamage(state, attacker, actualDamage);
  const shieldNaruto = state.characters.find((unit) => unit.team === attacker.team && unit.id === "naruto" &&
    unit.passiveSkillId === "naruto-nine-tails-bond" && unit.nineTailsTriggeredIds.length && unit.alive);
  if (shieldNaruto && attacker.id === shieldNaruto.id && actualDamage > 0) {
    const amount = Math.floor(actualDamage * SKILL_DATA["naruto-nine-tails-bond"].levels[1].teammateShieldRatio);
    for (const teammateId of shieldNaruto.nineTailsTriggeredIds) {
      const teammate = state.characters.find((unit) => unit.id === teammateId && unit.alive);
      if (teammate && amount > 0) {
        teammate.shieldHp += amount;
        shieldsGranted.push({ targetId: teammate.id, amount, total: teammate.shieldHp });
      }
    }
  }
  const jinchurikiLifesteal = !actionHealingBlocked(attacker, state.round, true) && isJinchuriki && jinchurikiLevel >= 2 && attacker.jinchurikiActive && actualDamage > 0
    ? applyBattleHeal(attacker, actualDamage * (SKILL_DATA.jinchuriki.levels[2].lifesteal ?? 0) * actionLifestealRatio(attacker, state.round)) : 0;
  healedAmount += jinchurikiLifesteal;
  const treasureLifesteal = !actionHealingBlocked(attacker, state.round, true) && actualDamage > 0 && attacker.lifesteal > 0
    ? applyBattleHeal(attacker, actualDamage * attacker.lifesteal * actionLifestealRatio(attacker, state.round)) : 0;
  healedAmount += treasureLifesteal;
  const armamentHeal = armamentTrueDamage && actualDamage > 0 && !actionHealingBlocked(attacker, state.round, true)
    ? applyBattleHeal(attacker, actualDamage * .1 * actionLifestealRatio(attacker, state.round)) : 0;
  healedAmount += armamentHeal;
  const yoruLifesteal = attacker.id === YORU.id && !skill && actualDamage > 0 && !actionHealingBlocked(attacker, state.round, true)
    ? applyBattleHeal(attacker, actualDamage * .7 * actionLifestealRatio(attacker, state.round)) : 0;
  healedAmount += yoruLifesteal;
  const nineTailsLifesteal = !actionHealingBlocked(attacker, state.round, true) && actualDamage > 0 && attacker.nineTailsLowHpActive
    ? applyBattleHeal(attacker, actualDamage * SKILL_DATA["naruto-nine-tails-bond"].levels[1].lifesteal * actionLifestealRatio(attacker, state.round)) : 0;
  healedAmount += nineTailsLifesteal;
  syncNineTailsPassive(attacker, state);
  // An attack attempt grants armor even when the target dodges; one action grants one stack.
  if (deepSeaDefenseGain) attacker.def += deepSeaDefenseGain;
  const teacherBuffs = [];
  if (isNormalAttack && attacker.originalTeam === "ally" && !attacker.summonerId && !attacker.tangSummonKind &&
      state.characters.filter((unit) => unit.alive && unit.currentHp > 0 && unit.team === attacker.team).length >= 3)
    for (const ally of state.characters.filter((unit) => unit.alive && unit.currentHp > 0 && unit.team === attacker.team && unit.id !== attacker.id && unit.extraPassiveSkillIds?.includes("three-teachers"))) {
      ally.atk += 5;
      ally.teacherAttackGained = (ally.teacherAttackGained ?? 0) + 5;
      teacherBuffs.push({ targetId: ally.id, attackGain: 5, totalAttackGain: ally.teacherAttackGained, effectiveAtk: ally.atk });
    }
  const jinchurikiExpired = attacker.jinchurikiActive && attacker.currentHp >= attacker.maxHp * .5;
  if (jinchurikiExpired) {
    attacker.atk -= attacker.jinchurikiAttackBonus;
    attacker.jinchurikiAttackBonus = 0;
    attacker.jinchurikiActive = false;
  }
  enforceDebuffImmunity(target);
  return {
    type: "attack", attackerId: attacker.id, targetId: target.id, damage, dodged, teacherBuffs, sealedHeadTrueDamage,
    hit: !dodged, dodgeChance, critical, critChance, skilled: Boolean(skill), blackFlash, blackFlashHits: target.blackFlashHits ?? 0,
    ...(sukunaDomainAttack ? { sukunaDomainAttack: true, trueDamage: true } : {}),
    attackKind: directDamageSkill ? "skill" : "normal",
    attackType: skill?.attackType || attacker.attackType || "melee",
    skillId: skill?.id ?? null, skillLevel: skill?.level ?? null,
    skillName: skill?.name ?? null, yoruCounterTriggered, yoruCounterPreventedDamage, yoruLifesteal,
    warhammerVulnerableUntilRound: skill?.id === "eren-warhammer" ? attacker.warhammerVulnerableUntilRound : null,
    normalPassiveId: attacker.normalPassiveId ?? null, edwardTrueDamage, armamentTrueDamage, deepSeaDefenseGain,
    attackerDef: deepSeaDefenseGain ? attacker.def : null,
    skillCastId: skill ? [state.battleId ?? "battle", state.round, attacker.id].join(":") : null,
    skillMultiplier: skill ? skillMultiplier : null,
    skillAttackPower: skill?.attackFormula ? skillAttackPower : null,
    skillCloneCount: skill?.cloneCount ?? null,
    defenseBonusApplied,
    freeWillDefenseStacks: skill?.id === "eren-free-will" ? attacker.freeWillDefenseStacks : null,
    freeWillTriggerCount: skill?.id === "eren-free-will" ? attacker.freeWillTriggers : null,
    healedAmount, oneEyeTriggered, oneEyeHealedAmount, treasureLifesteal, armamentHeal, actualDamage, calculatedDamage: damage, attackerHp: attacker.currentHp, damageSkillTriggered,
    evolutionHeals, oneEyeKingAttackBonus, nineTailsLifesteal,
    summonerId: summoner?.id ?? null, summonerHealedAmount, summonerHp: summoner?.currentHp ?? null,
    hpBefore: targetHpBefore,
    shieldAbsorbed, targetShield: target.shieldHp, shieldsGranted, weaknessApplied: target.weaknessRound === state.round + 1,
    extraTrueDamage, predatorKillBonus, jinchurikiLifesteal,
    trialDamage, burnStacks: target.burnStacks ?? 0, bleedStacks: target.bleedStacks ?? 0,
    gunDevilBleedStacks: target.gunDevilBleedStacks ?? 0, nightGuyBurnStacks: target.nightGuyBurnStacks ?? 0,
    stageFourHealReduced: Boolean(target.stageFourHealReduced),
    gojoVulnerableUntilRound: target.gojoVulnerableUntilRound ?? 0,
    burnStacksApplied: (target.burnStacks ?? 0) - burnStacksBefore,
    bleedStacksApplied: (target.bleedStacks ?? 0) - bleedStacksBefore,
    stunApplied: actualDamage > 0 && skill?.id === "odin-gungnir" || medusaStun || silverStun, scorpionHeals,
    tauntApplied: Boolean(skill?.tauntNextRound), jinchurikiExpired,
    jinchurikiTriggered,
    elitePassiveTriggered,
    passiveTriggered: passiveTriggered ? { skillId: passiveTriggered.skillId, damageImmune: Boolean(passiveTriggered.damageImmune) } : null,
    defenseReduced, armorReductionApplied, attackGuard, quinqueGuardTriggered,
    quinqueGuardUses: target.quinqueGuardUses, arimaHitCount, arimaWeaknessRevealed, arimaCritAwakened,
    silenceUntilRound: skill?.id === "arima-pierce" && actualDamage > 0 || shijiSilence || byakuganSilence ? target.silencedThroughRound : null,
    phaseChange, bombAttached, segmentIndex: attackOptions.segmentIndex ?? null,
    segmentCount: attackOptions.segmentCount ?? null, skillCastNumber: attackOptions.skillCastNumber ?? null,
    targetDef: target.def,
    attackerTeam: attacker.team,
    targetHp: target.currentHp, targetMaxHp: target.maxHp, targetDied: died,
    bulletHoleStacks,
  };
}

function recordC0Action(state, event) {
  const c0 = state.c0;
  if (!c0 || c0.detonated || event.type !== "attack") return null;
  if (c0.currentRound !== state.round) {
    c0.currentRound = state.round;
    c0.playerActionDone = false;
    c0.bossActionDone = false;
  }
  const actor = state.characters.find((character) => character.id === event.attackerId);
  if (actor?.team === "ally") c0.playerActionDone = true;
  if (actor?.id === c0.bossId) c0.bossActionDone = true;
  if (!c0.playerActionDone || !c0.bossActionDone) return null;
  c0.completedRounds += 1;
  c0.playerActionDone = false;
  c0.bossActionDone = false;
  return { type: "c0-charge", bossId: c0.bossId, completedRounds: c0.completedRounds, accumulatedDamage: c0.completedRounds * c0.damagePerRound };
}

function resolveTrueDamageSkill(state, attacker, target, skill, amount) {
  const hpBefore = target.currentHp;
  const reduced = target.tangSummonKind === "wukong" && target.wukongReductionRound === state.round
    ? Math.floor(amount * (1 - SKILL_DATA["wukong-fate"].levels[1].damageResistance)) : amount;
  const amplified = applyTojiExhaustion(target, reduced);
  const shieldAbsorbed = Math.min(amplified, target.shieldHp ?? 0);
  target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - shieldAbsorbed);
  let damage = amplified - shieldAbsorbed;
  const trialDamage = applyTrialDamage(state, target, damage);
  if (trialDamage.makimaImmune || trialDamage.odinImmune || trialDamage.delayedDamage || trialDamage.heraclesHitsRemaining != null ||
      trialDamage.pathsImmune || trialDamage.cloneSpent || trialDamage.damageAdjusted) damage = trialDamage.dealt;
  const actualDamage = trialDamage.emergencyHeal ? trialDamage.dealt : hpBefore - target.currentHp;
  accumulateBombDamage(state, target.id, actualDamage);
  const targetDied = handleDeath(target);
  const scorpionHeals = healScorpionAllies(state, target, actualDamage);
  const summoner = attacker.summonerId && state.characters.find((unit) => unit.id === attacker.summonerId);
  const summonerHealedAmount = summoner?.alive && !actionHealingBlocked(summoner, state.round) &&
      summoner.passiveSkillId === "tang-flesh" && (summoner.passiveLevel ?? 1) >= 2
    ? applyBattleHeal(summoner, actualDamage * SKILL_DATA["tang-flesh"].levels[2].summonHealRatio) : 0;
  const evolutionHeals = healTangCompassionFromDamage(state, attacker, actualDamage);
  return { type: "attack", attackerId: attacker.id, attackerTeam: attacker.team, targetId: target.id,
    skillId: skill.id, skillName: skill.name, skillLevel: skill.level, skilled: true, attackKind: "skill",
    attackType: "magic", trueDamage: true, damage, actualDamage, calculatedDamage: damage,
    dodged: false, hit: true, critical: false, shieldAbsorbed, targetShield: target.shieldHp, trialDamage, scorpionHeals,
    targetHp: target.currentHp, targetMaxHp: target.maxHp, targetDied, attackerHp: attacker.currentHp,
    summonerId: summoner?.id ?? null, summonerHealedAmount, summonerHp: summoner?.currentHp ?? null,
    evolutionHeals };
}

function resolveAttackTitanHpDamage(state, attacker, target, attackKind = "normal") {
  if (!target?.alive || target.currentHp <= 0) return null;
  const rule = SKILL_DATA["eren-coordinate"].levels[1];
  const power = attackKind === "skill"
    ? Math.floor(attacker.maxHp * rule.skillMaxHpDamageRatio)
    : Math.floor((attacker.maxHp - attacker.currentHp) * rule.missingHpDamageRatio);
  if (power <= 0) return null;
  const before = target.currentHp;
  let damage = calculateDamage({ atk: power }, { def: combatDefense(target, state.round) });
  if (attacker.weaknessRound === state.round) damage = Math.max(1, Math.floor(damage * .5));
  if (attacker.damageDealtMultiplier > 1) damage = Math.floor(damage * attacker.damageDealtMultiplier);
  if (Number.isFinite(target.damageTakenMultiplier) && target.damageTakenMultiplier !== 1) damage = Math.floor(damage * target.damageTakenMultiplier);
  if (target.borosPhase === 1) damage = Math.max(1, Math.floor(damage * .9));
  if (target.id === "tang" && state.characters.some((unit) => unit.summonerId === "tang" && unit.alive))
    damage = Math.max(1, Math.floor(damage * .8));
  if (target.tangSummonKind === "wukong" && target.wukongReductionRound === state.round)
    damage = Math.max(1, Math.floor(damage * (1 - SKILL_DATA["wukong-fate"].levels[1].damageResistance)));
  if (target.id === "armored-titan" && target.armorReductionStartRound != null &&
      state.round >= target.armorReductionStartRound && state.round <= target.armorReductionUntilRound)
    damage = Math.max(1, Math.floor(damage * (1 - SKILL_DATA["reiner-sat-down"].levels[1].reduction)));
  damage = applyTojiExhaustion(target, applyNormalDamageReduction(target, damage));
  const shieldAbsorbed = Math.min(damage, target.shieldHp ?? 0);
  target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - shieldAbsorbed);
  const trialDamage = applyTrialDamage(state, target, damage - shieldAbsorbed, "attached");
  const actualDamage = trialDamage.emergencyHeal ? trialDamage.dealt : Math.max(0, before - target.currentHp);
  accumulateBombDamage(state, target.id, actualDamage);
  const targetDied = handleDeath(target);
  const scorpionHeals = healScorpionAllies(state, target, actualDamage);
  const evolutionHeals = healTangCompassionFromDamage(state, attacker, actualDamage);
  return { type: "attack-titan-hp-damage", attackerId: attacker.id, targetId: target.id,
    round: state.round, hpSnapshot: attacker.currentHp, attackKind, power, actualDamage, shieldAbsorbed,
    targetShield: target.shieldHp, targetHp: target.currentHp, targetDied, trialDamage, scorpionHeals, evolutionHeals };
}

function resolveCloneSplash(state, attacker, primary, skill, random) {
  const splash = [];
  const otherTargets = state.characters.filter((unit) => unit.team !== attacker.team && unit.id !== primary.targetId && unit.alive && unit.currentHp > 0);
  const primaryTarget = state.characters.find((unit) => unit.id === primary.targetId);
  const splashTargets = otherTargets.length ? otherTargets : primaryTarget?.alive && primaryTarget.currentHp > 0 ? [primaryTarget] : [];
  for (const target of splashTargets) {
    const splashRatio = otherTargets.length ? skill.splashRatio : skill.singleTargetSplashRatio ?? skill.splashRatio;
    const base = Math.floor(primary.calculatedDamage * splashRatio);
    const dodged = !attacker.unavoidableAttack && random() < getSkillDodgeChance(target);
    let damage = dodged ? 0 : applyTojiExhaustion(target, applyNormalDamageReduction(target, calculateDamage({ atk: base }, { def: combatDefense(target, state.round) })));
    const shieldAbsorbed = Math.min(damage, target.shieldHp ?? 0);
    target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - shieldAbsorbed);
    damage -= shieldAbsorbed;
    const hpBefore = target.currentHp;
    const trialDamage = applyTrialDamage(state, target, damage, target.id === primary.targetId ? "attached" : "attack");
    if (trialDamage.makimaImmune || trialDamage.odinImmune || trialDamage.delayedDamage || trialDamage.heraclesHitsRemaining != null || trialDamage.damageAdjusted) damage = trialDamage.dealt;
    const actualDamage = hpBefore - target.currentHp;
    accumulateBombDamage(state, target.id, actualDamage);
    const targetDied = handleDeath(target);
    const scorpionHeals = healScorpionAllies(state, target, actualDamage);
    const evolutionHeals = healTangCompassionFromDamage(state, attacker, actualDamage);
    splash.push({ type: "attack", attackerId: attacker.id, attackerTeam: attacker.team, targetId: target.id,
      skillId: skill.id, skillName: skill.name, skillLevel: skill.level, skilled: true, splash: true,
      attackKind: "skill", attackType: "magic", damage, actualDamage, calculatedDamage: damage,
      dodged, hit: !dodged, critical: false, shieldAbsorbed, targetShield: target.shieldHp, trialDamage, scorpionHeals, evolutionHeals,
      targetHp: target.currentHp, targetMaxHp: target.maxHp, targetDied, attackerHp: attacker.currentHp, round: state.round });
  }
  return splash;
}

function resolveChakraBurst(state, attacker, target, skill, random) {
  if (!target?.alive) return null;
  const clones = Math.max(0, attacker.chakraClones ?? 0);
  const power = Math.floor(clones * .5 * attacker.atk);
  if (power <= 0) return null;
  const before = target.currentHp;
  const requested = applyNormalDamageReduction(target, applyTojiExhaustion(target,
    calculateDamage({ atk: Math.max(1, power) }, { def: combatDefense(target, state.round) })));
  const shieldAbsorbed = Math.min(requested, target.shieldHp ?? 0);
  target.shieldHp -= shieldAbsorbed;
  const trialDamage = applyTrialDamage(state, target, requested - shieldAbsorbed, "attached");
  const actualDamage = before - target.currentHp;
  const targetDied = handleDeath(target);
  const evolutionHeals = healTangCompassionFromDamage(state, attacker, actualDamage);
  if (canReceiveDebuff(target) && actualDamage > 0 && !targetDied && random() < .25) target.stunNextAction = true;
  return { type: "attack", attackerId: attacker.id, attackerTeam: attacker.team, targetId: target.id,
    skillId: skill.id, skillName: "超大玉螺旋丸", skillLevel: skill.level, skilled: true,
    attackKind: "skill", attackType: "melee", chakraBurst: true, damage: trialDamage.dealt,
    actualDamage, calculatedDamage: requested - shieldAbsorbed, shieldAbsorbed,
    targetShield: target.shieldHp, targetHp: target.currentHp, targetMaxHp: target.maxHp,
    targetDied, attackerHp: attacker.currentHp, trialDamage, evolutionHeals,
    stunApplied: actualDamage > 0 && !targetDied && target.stunNextAction };
}

function createTangSummon(state, summoner, skill, random) {
  const seen = summoner.tangSummonedKinds ??= [];
  const kind = chooseTangSummon(skill.level, seen, random);
  if (!kind) return { type: "summon-failed", round: state.round, summonerId: summoner.id,
    skillName: skill.name, reason: "本场已召唤过该种类" };
  const visual = tangSummonVisual(kind);
  const stats = tangSummonStats(kind, { ...summoner, currentRound: state.round });
  const skillConfig = SKILL_DATA[visual.skillId];
  const summoned = { ...visual, ...stats, id: `tang-${kind}-${state.round}`, tangSummonKind: kind,
    summonerId: summoner.id, team: summoner.team, originalTeam: summoner.originalTeam ?? summoner.team,
    controlledByMakima: Boolean(summoner.controlledByMakima), row: "front", position: "front", rosterOrder: 10,
    maxHp: stats.hp, currentHp: stats.hp, alive: true, critChance: summoner.critChance ?? COMBAT_RULES.baseCritChance,
    critMultiplier: summoner.critMultiplier ?? COMBAT_RULES.critMultiplier,
    skills: [{ ...skillConfig, ...skillConfig.levels[1], chance: skill.summonSkillChance, level: 1 }] };
  if (summoner.tangSummonHpBonus) {
    summoned.maxHp += summoner.tangSummonHpBonus;
    summoned.hp = summoned.maxHp;
    summoned.currentHp = summoned.maxHp;
  }
  summoned.healingBlocked = Boolean(summoner.healingBlocked);
  const fallingDevil = state.characters.find((unit) => unit.id === "falling-devil" && unit.alive);
  if (fallingDevil && summoned.team === "ally") attachGravityHealing(state, summoned, fallingDevil);
  if (summoner.odinMimirStat) {
    const stat = summoner.odinMimirStat;
    summoned.odinMimirStat = stat;
    summoned[stat] = Math.max(stat === "maxHp" ? 1 : 0, Math.floor(summoned[stat] * .5));
    if (stat === "maxHp") { summoned.hp = summoned.maxHp; summoned.currentHp = summoned.maxHp; }
  }
  state.characters.push(summoned);
  seen.push(kind);
  const tangRun = state.runCharacterStates?.[summoner.id]
    ?? (state.runCharacterState?.characterId === summoner.id ? state.runCharacterState : null);
  const repeatedWukong = kind === "wukong" && !summoner.tangWukongReconciled &&
    tangRun?.lastSuccessfulTangSummonKind === "wukong";
  if (tangRun) tangRun.lastSuccessfulTangSummonKind = kind;
  if (repeatedWukong) {
    summoned.currentHp = Math.max(1, Math.floor(summoned.maxHp * 0.5));
    summoner.tangRepeatedWukongAtkBonus = Math.floor(summoner.atk * 0.1);
    summoner.atk += summoner.tangRepeatedWukongAtkBonus;
  }
  summoner.tangActiveSummonId = summoned.id;
  summoner.tangMeditating = true;
  summoner.tangMeditationRounds = 0;
  summoner.tangSummonStartRound = state.round;
  return { type: "summon", round: state.round, summonerId: summoner.id,
    skillName: skill.name, character: { ...summoned }, repeatedWukong,
    tangAtkBonus: summoner.tangRepeatedWukongAtkBonus ?? 0 };
}

function grantTangSummonKillGrowth(state, attacker, target, hit) {
  if (!hit?.targetDied || !attacker.tangSummonKind || target.tangSummonGrowthCounted) return;
  const tang = state.characters.find((unit) => unit.id === attacker.summonerId && unit.alive);
  const level = tang?.skills?.find((skill) => skill.id === "journey-west")?.level ?? 0;
  const growth = {
    "white-horse": level >= 3 ? { spd: 5 } : null,
    bajie: level >= 5 ? { maxHp: 50 } : null,
    shaseng: level >= 7 ? { def: 5 } : null,
    wukong: level >= 10 ? { spd: 5, atk: 5, def: 5, maxHp: 50 } : null,
  }[attacker.tangSummonKind];
  if (!growth) return;
  target.tangSummonGrowthCounted = true;
  const run = state.runCharacterStates?.[tang.id]
    ?? (state.runCharacterState?.characterId === tang.id ? state.runCharacterState : null);
  for (const [stat, amount] of Object.entries(growth)) {
    tang[stat] += amount;
    if (run && Number.isFinite(run[stat])) run[stat] += amount;
  }
  hit.tangSummonGrowth = { recipientId: tang.id, ...growth };
}

function syncTangSummons(state, events) {
  const tang = state.characters.find((unit) => unit.id === "tang");
  if (!tang) return;
  const summons = state.characters.filter((unit) => unit.summonerId === tang.id && unit.alive && unit.currentHp > 0);
  if (!tang.alive || tang.currentHp <= 0) {
    for (const summon of summons) {
      summon.currentHp = 0; summon.alive = false;
      events.push({ type: "summon-dismissed", targetId: summon.id, summonerId: tang.id, round: state.round });
    }
  }
  if (!tang.alive || !summons.length) {
    if (tang.tangRepeatedWukongAtkBonus) {
      tang.atk -= tang.tangRepeatedWukongAtkBonus;
      tang.tangRepeatedWukongAtkBonus = 0;
    }
    if (tang.tangMeditating) events.push({ type: "meditation-end", summonerId: tang.id, round: state.round });
    tang.tangMeditating = false; tang.tangActiveSummonId = null; tang.tangMeditationRounds = 0;
    tang.meditationDharmaRounds = 0;
  }
}

function resolveNichirinBonus(state, attacker, target, attack) {
  if (!attacker.normalAttackCurrentHpRatio || attack.dodged || attack.actualDamage <= 0 ||
    !target.alive || target.currentHp <= 0) return null;
  const requested = Math.floor(target.currentHp * attacker.normalAttackCurrentHpRatio);
  if (requested <= 0) return null;
  const hpBefore = target.currentHp;
  const amplified = applyTojiExhaustion(target, requested);
  const shieldAbsorbed = Math.min(amplified, target.shieldHp ?? 0);
  target.shieldHp = Math.max(0, (target.shieldHp ?? 0) - shieldAbsorbed);
  let damage = amplified - shieldAbsorbed;
  const trialDamage = applyTrialDamage(state, target, damage, "attached");
  if (trialDamage.makimaImmune || trialDamage.odinImmune || trialDamage.delayedDamage || trialDamage.heraclesHitsRemaining != null || trialDamage.damageAdjusted) damage = trialDamage.dealt;
  const actualDamage = hpBefore - target.currentHp;
  accumulateBombDamage(state, target.id, actualDamage);
  const targetDied = handleDeath(target);
  const scorpionHeals = healScorpionAllies(state, target, actualDamage);
  const evolutionHeals = healTangCompassionFromDamage(state, attacker, actualDamage);
  if (targetDied) state.bombs = state.bombs.filter((bomb) => bomb.targetId !== target.id);
  const phaseChange = targetDied ? null : changeBorosPhase(state, target);
  return { type: "treasure-damage", treasureId: "nichirin_blade", attackerId: attacker.id,
    targetId: target.id, round: state.round, basisHp: hpBefore, requested,
    damage, actualDamage, shieldAbsorbed, targetShield: target.shieldHp, trialDamage, scorpionHeals, evolutionHeals,
    hpBefore, hpAfter: target.currentHp, targetDied, phaseChange };
}

function resolveJasonBonus(state, attacker, target, attack) {
  if (!attacker.everyThirdNormalAttack || attack.skilled) return null;
  attacker.normalAttackCount = (attacker.normalAttackCount ?? 0) + 1;
  if (attacker.normalAttackCount % 3 || attack.dodged || attack.actualDamage <= 0 || !target.alive) return null;
  const maxHpBefore = target.maxHp;
  const requested = Math.floor(maxHpBefore * attacker.everyThirdNormalAttack.maxHpRatio);
  const reduction = Math.min(requested, maxHpBefore - 1);
  if (reduction <= 0) return null;
  const hpBefore = target.currentHp;
  target.maxHp = maxHpBefore - reduction;
  target.currentHp = Math.min(hpBefore, target.maxHp);
  return { type: "jason-max-hp", attackerId: attacker.id, targetId: target.id, round: state.round,
    skillName: attacker.everyThirdNormalAttack.name, attackCount: attacker.normalAttackCount,
    requested, reduction, maxHpBefore, maxHpAfter: target.maxHp,
    hpBefore, hpAfter: target.currentHp, actualDamage: 0 };
}

function detonateC0(state) {
  const c0 = state.c0;
  if (!c0 || c0.detonated) return null;
  c0.detonated = true;
  const damage = c0.completedRounds * c0.damagePerRound;
  const targets = state.characters.filter((character) => character.team === "ally" && character.alive && character.currentHp > 0)
    .map((player) => {
      const hpBefore = player.currentHp;
      const shieldAbsorbed = Math.min(damage, player.shieldHp ?? 0);
      player.shieldHp = Math.max(0, (player.shieldHp ?? 0) - shieldAbsorbed);
      player.currentHp = Math.max(0, hpBefore - (damage - shieldAbsorbed));
      const died = handleDeath(player);
      return { targetId: player.id, hpBefore, hpAfter: player.currentHp, shieldAbsorbed,
        targetShield: player.shieldHp, actualDamage: hpBefore - player.currentHp, died };
    });
  return { type: "c0-detonate", bossId: c0.bossId, completedRounds: c0.completedRounds,
    damage, targets, trueDamage: true };
}

// Resolve the complete battle up front. The UI only replays these immutable results,
// so animation speed cannot affect random choices or apply damage twice.
function applyTrialBattleStart(state, events, random) {
  for (const odinTarget of state.characters.filter((unit) => unit.team === "ally" && unit.odinMimirStat))
    events.push({ type: "odin-mimir", targetId: odinTarget.id, stat: odinTarget.odinMimirStat,
      targetHp: odinTarget.currentHp, targetMaxHp: odinTarget.maxHp });
  for (const esdeath of state.characters.filter((unit) => unit.alive && unit.trialPassive === "esdeath")) {
    for (const target of state.characters.filter((unit) => unit.team !== esdeath.team && unit.alive)) {
      target.frozenThroughRound = 2;
      target.spd = Math.max(0, target.spd - 80);
      if (Number.isFinite(target.spdWithoutRoundEffects)) target.spdWithoutRoundEffects = Math.max(0, target.spdWithoutRoundEffects - 80);
      events.push({ type: "trial-freeze", attackerId: esdeath.id, targetId: target.id,
        throughRound: 2, speedLoss: 80, effectiveSpd: target.spd });
    }
  }
  for (const ahFu of state.characters.filter((unit) => unit.alive && unit.trialPassive === "ah_fu")) {
    const opponents = state.characters.filter((unit) => unit.team !== ahFu.team && unit.alive && unit.currentHp > 0);
    const target = opponents[Math.floor(Math.min(.999999999999, Math.max(0, Number(random()) || 0)) * opponents.length)];
    if (!target) continue;
    const amount = Math.min(15, Math.max(0, target.def));
    target.def -= amount;
    ahFu.def += amount;
    ahFu.stolenDefense = { targetId: target.id, amount, returned: false };
    events.push({ type: "ah-fu-steal", attackerId: ahFu.id, targetId: target.id,
      amount, targetDef: target.def, attackerDef: ahFu.def });
  }
}

function resolveAhFuDefeat(state, target, events) {
  if (target.trialPassive !== "ah_fu" || !target.stolenDefense || target.stolenDefense.returned) return;
  const stolen = target.stolenDefense;
  const victim = state.characters.find((unit) => unit.id === stolen.targetId);
  if (victim) victim.def += stolen.amount;
  stolen.returned = true;
  events.push({ type: "ah-fu-return", attackerId: target.id, targetId: stolen.targetId,
    amount: stolen.amount, targetDef: victim?.def ?? null, round: state.round });
}

function resolveTrialRoundEnd(state) {
  const events = [];
  for (const unit of state.characters) {
    if (!unit.alive || unit.currentHp <= 0) continue;
    const due = (unit.delayedDamage ?? []).filter((entry) => entry.dueRound <= state.round);
    unit.delayedDamage = (unit.delayedDamage ?? []).filter((entry) => entry.dueRound > state.round);
    for (const item of due) {
      const before = unit.currentHp;
      const effect = applyTrialDamage(state, unit, item.amount, "due");
      const died = handleDeath(unit);
      events.push({ type: "trial-delayed-hit", targetId: unit.id, round: state.round,
        requested: item.amount, damage: before - unit.currentHp, hpAfter: unit.currentHp,
        maxHpAfter: unit.maxHp, targetDied: died, effect });
      if (died) resolveAhFuDefeat(state, unit, events);
      if (died) break;
    }
    if (!unit.alive) continue;
    const previousBleedStacks = unit.bleedStacks ?? 0;
    expireBleed(state, unit);
    if (previousBleedStacks !== unit.bleedStacks)
      events.push({ type: "bleed-expire", round: state.round, targetId: unit.id,
        stacks: unit.bleedStacks, gunDevilBleedStacks: unit.gunDevilBleedStacks });
    for (const [effect, stacks, ratio] of [["流血", unit.bleedStacks ?? 0, TRIAL_RULES.bleedFractionPerStack],
      ["灼烧", unit.burnStacks ?? 0, TRIAL_RULES.burnFractionPerStack],
      ["中毒", unit.poisonStacks ?? 0, TRIAL_RULES.poisonFractionPerStack]]) {
      if (stacks <= 0 || !unit.alive) continue;
      const before = unit.currentHp;
      const stunnedBurn = effect === "灼烧" && (unit.stunNextAction || unit.stunnedThisRound === state.round);
      const amount = Math.max(1, Math.floor(unit.maxHp * ratio * stacks * (stunnedBurn ? 2 : 1)));
      const result = applyTrialDamage(state, unit, amount, "dot");
      const died = handleDeath(unit);
      const bleedHeals = [];
      if (effect === "流血" && before > unit.currentHp) {
        const actualLoss = before - unit.currentHp;
        const sukuna = state.characters.find((entry) => sukunaDomainActive(state, entry) &&
          livingUnit(entry) && entry.team !== unit.team);
        const bySource = new Map();
        for (const batch of unit.bleedBatches) if (batch.sourceId && batch.sourceId !== sukuna?.id)
          bySource.set(batch.sourceId, (bySource.get(batch.sourceId) ?? 0) + batch.stacks);
        for (const [sourceId, sourceStacks] of bySource) {
          const source = state.characters.find((entry) => entry.id === sourceId && livingUnit(entry));
          if (!source) continue;
          const portion = Math.floor(actualLoss * sourceStacks / stacks);
          const healed = applyBattleHeal(source, Math.floor(portion * .4));
          if (healed) bleedHeals.push({ sourceId, healed, hpAfter: source.currentHp });
        }
        if (sukuna) {
          const healed = applyBattleHeal(sukuna, actualLoss);
          if (healed) bleedHeals.push({ sourceId: sukuna.id, healed, hpAfter: sukuna.currentHp, domainDrain: true });
        }
      }
      events.push({ type: "trial-dot", targetId: unit.id, round: state.round, name: effect,
        stacks, stunnedBurn, damage: before - unit.currentHp, hpAfter: unit.currentHp, bleedHeals,
        maxHpAfter: unit.maxHp, targetDied: died, effect: result });
      if (died) resolveAhFuDefeat(state, unit, events);
    }
  }
  const eternity = state.round >= 5
    ? state.characters.find((unit) => unit.id === "eternity-devil" && unit.alive) : null;
  if (eternity) {
    const targets = state.characters.filter((unit) => unit.team === "ally" && unit.alive && unit.currentHp > 0 && !unit.suffocating);
    for (const target of targets) target.suffocating = true;
    if (targets.length) {
      const attackBonus = eternity.suffocationAwakened ? 0 : 50;
      if (attackBonus) {
        eternity.atk += attackBonus;
        eternity.suffocationAwakened = true;
      }
      events.push({ type: "eternity-suffocation", round: state.round,
        attackerId: eternity.id, targets: targets.map((unit) => unit.id),
        attackBonus, effectiveAtk: eternity.atk });
    }
  }
  if (state.round >= 5) for (const unit of state.characters.filter((item) => item.trialPassive === "ah_fu" && item.alive && item.currentHp > 0)) {
    unit.alive = false; unit.currentHp = 0;
    events.push({ type: "ah-fu-escape", attackerId: unit.id, round: state.round,
      targetId: unit.stolenDefense?.targetId, amount: unit.stolenDefense?.amount ?? 0 });
  }
  return events;
}

function resolveGoldGourd(state, attacker, target, skill) {
  if (!target?.alive || target.currentHp <= 0) return null;
  const stacksApplied = canReceiveDebuff(target) ? skill.stacks + 1 : 0; // The hit includes Gold King's passive burn.
  addTimedStacks(state, target, "burn", stacksApplied);
  const stunnedBurn = Boolean(target.stunNextAction || target.stunnedThisRound === state.round);
  const requested = Math.max(1, Math.floor(target.maxHp * TRIAL_RULES.burnFractionPerStack * target.burnStacks * (stunnedBurn ? 2 : 1)));
  const before = target.currentHp;
  const result = applyTrialDamage(state, target, requested, "dot");
  const targetDied = handleDeath(target);
  return { type: "gold-gourd", round: state.round, attackerId: attacker.id, attackerTeam: attacker.team,
    targetId: target.id, skillId: skill.id, skillName: skill.name, stacksApplied,
    stacks: target.burnStacks, stunnedBurn, requested, actualDamage: before - target.currentHp,
    targetHp: target.currentHp, targetMaxHp: target.maxHp, targetDied, effect: result };
}

const AGING_CHOICE_ROUNDS = Object.freeze([3, 15, 30]);
const AGING_TREASURE_GRADES = Object.freeze({ 3: "common", 15: "rare", 30: "legendary" });

function agingTreasureGrade(id) {
  if (id === GIANT_SPINAL_FLUID.id || id === GUN_DEVIL_FRAGMENT.id) return "rare";
  return TREASURE_DATA[id]?.grade ?? null;
}

function eligibleAgingTreasures(state, round) {
  const grade = AGING_TREASURE_GRADES[round];
  return state.characters.filter((unit) => unit.originalTeam === "ally" && !unit.summonerId)
    .flatMap((unit) => (state.runCharacterStates?.[unit.id]?.permanentEffects ?? [])
      .map((effect, index) => ({ ownerId: unit.id, index, id: effect.id }))
      .filter((entry) => agingTreasureGrade(entry.id) === grade));
}

function revokeAgingTreasure(state, entry) {
  const member = state.runCharacterStates?.[entry.ownerId];
  const unit = state.characters.find((candidate) => candidate.id === entry.ownerId);
  if (!member || !unit) return null;
  const [effect] = member.permanentEffects.splice(entry.index, 1);
  if (!effect) return null;
  for (const stat of ["atk", "def", "spd", "maxHp"]) {
    // Hogyoku's running totals are display records; the actual gains live in
    // separate per-character growth effects below.
    const amount = effect.id === "hogyoku_fragment" ? 0 : effect[stat] ?? 0;
    if (!amount) continue;
    member[stat] = Math.max(stat === "maxHp" ? 1 : 0, member[stat] - amount);
    unit[stat] = Math.max(stat === "maxHp" ? 1 : 0, unit[stat] - amount);
  }
  member.currentHp = Math.min(member.currentHp, member.maxHp);
  unit.currentHp = Math.min(unit.currentHp, unit.maxHp);
  unit.hp = unit.maxHp;
  if (effect.critRateBonus) {
    member.critRate = Math.max(0, member.critRate - effect.critRateBonus);
    unit.critChance = Math.max(0, (unit.critChance ?? 0) - effect.critRateBonus);
  }
  const modifiers = getTreasureCombatModifiers(member);
  unit.damageReductionBonus = Math.max(0, (unit.damageReductionBonus ?? 0) - (effect.damageReduction ?? 0));
  unit.dodgeRateBonus = Math.max(0, (unit.dodgeRateBonus ?? 0) - (effect.dodgeRateBonus ?? 0));
  unit.baseDodgeRateBonus = Math.max(0, (unit.baseDodgeRateBonus ?? 0) - (effect.dodgeRateBonus ?? 0));
  unit.lifesteal = Math.max(0, (unit.lifesteal ?? 0) - (effect.lifesteal ?? 0));
  unit.normalAttackCurrentHpRatio = modifiers.normalAttackCurrentHpRatio;
  unit.stoneMaskHealingBlocked = hasStoneMask(member);
  unit.quinqueGuard = member.permanentEffects.some((item) => item.id === "quinque_guard");
  unit.quinqueCrit = member.permanentEffects.some((item) => item.id === "quinque_crit");
  unit.shikonOverhealShield = member.permanentEffects.some((item) => item.id === "shikon_fragment");
  const affectedAllies = [];
  if (effect.id === "hogyoku_fragment") {
    const prefix = `hogyoku-elite:${effect.sourceId}:`;
    for (const ally of state.characters.filter((candidate) => candidate.originalTeam === "ally" && !candidate.summonerId)) {
      const run = state.runCharacterStates?.[ally.id];
      if (!run) continue;
      const growth = run.permanentEffects.filter((item) => item.id === "hogyoku_growth" && item.sourceId?.startsWith(prefix));
      run.permanentEffects = run.permanentEffects.filter((item) => !growth.includes(item));
      for (const item of growth) for (const stat of ["atk", "def", "spd", "maxHp"]) if (item[stat]) {
        run[stat] = Math.max(stat === "maxHp" ? 1 : 0, run[stat] - item[stat]);
        ally[stat] = Math.max(stat === "maxHp" ? 1 : 0, ally[stat] - item[stat]);
      }
      run.currentHp = Math.min(run.currentHp, run.maxHp);
      ally.currentHp = Math.min(ally.currentHp, ally.maxHp);
      affectedAllies.push({ targetId: ally.id, combatStats: Object.fromEntries(
        ["atk", "def", "spd", "maxHp", "currentHp"].map((stat) => [stat, ally[stat]])) });
    }
  }
  return { ownerId: entry.ownerId, id: effect.id, name: TREASURE_DATA[effect.id]?.name ??
    (effect.id === GIANT_SPINAL_FLUID.id ? GIANT_SPINAL_FLUID.name : GUN_DEVIL_FRAGMENT.name),
    affectedAllies,
    combatStats: Object.fromEntries(["atk", "def", "spd", "maxHp", "currentHp", "critChance",
      "damageReductionBonus", "dodgeRateBonus", "lifesteal", "normalAttackCurrentHpRatio",
      "stoneMaskHealingBlocked", "quinqueGuard", "quinqueCrit", "shikonOverhealShield"]
      .map((stat) => [stat, unit[stat]])) };
}

export function resolveAgingChoice(state, choiceId, random = Math.random) {
  const pending = state?.pendingAgingChoice;
  if (!pending || !["battle", "permanent", "treasure"].includes(choiceId)) return null;
  const eligible = eligibleAgingTreasures(state, pending.round);
  if (choiceId === "treasure" && !eligible.length) return null;
  const removedTreasure = choiceId === "treasure"
    ? revokeAgingTreasure(state, eligible[Math.floor(Math.min(.999999999999, Math.max(0, Number(random()) || 0)) * eligible.length)]) : null;
  if (choiceId === "treasure" && !removedTreasure) return null;
  state.agingPenalties ??= [];
  if (choiceId !== "treasure") state.agingPenalties.push({ round: pending.round, choiceId, startsAt: pending.round + 1 });
  (state.agingResolvedRounds ??= []).push(pending.round);
  state.pendingAgingChoice = null;
  return { type: "aging-choice-result", round: pending.round, choiceId, removedTreasure };
}

function applyAgingPenalties(state, events) {
  if (!state.agingSkillSuppression || (state.agingPenaltyAppliedRounds ?? []).includes(state.round)) return;
  (state.agingPenaltyAppliedRounds ??= []).push(state.round);
  for (const penalty of state.agingPenalties ?? []) {
    if (state.round < penalty.startsAt) continue;
    const changes = [];
    for (const unit of state.characters.filter((item) => item.originalTeam === "ally" && item.alive && item.currentHp > 0)) {
      const member = state.runCharacterStates?.[unit.id];
      let amount = 0;
      let stat;
      if (penalty.choiceId === "battle") {
        stat = penalty.round === 15 ? "def" : "currentHp";
        amount = penalty.round === 15 ? 20 : Math.max(1, Math.floor(unit.maxHp * (penalty.round === 3 ? .05 : .15)));
        unit[stat] = Math.max(0, unit[stat] - amount);
        if (stat === "currentHp") handleDeath(unit);
      } else {
        stat = penalty.round === 3 ? "def" : penalty.round === 15 ? "maxHp" : "atk";
        amount = stat === "maxHp" ? Math.max(1, Math.floor((member?.maxHp ?? unit.maxHp) * .03)) : stat === "def" ? 3 : 10;
        if (member) {
          member[stat] = Math.max(stat === "maxHp" ? 1 : 0, member[stat] - amount);
          member.currentHp = Math.min(member.currentHp, member.maxHp);
        }
        unit[stat] = Math.max(stat === "maxHp" ? 1 : 0, unit[stat] - amount);
        if (stat === "maxHp") { unit.currentHp = Math.min(unit.currentHp, unit.maxHp); unit.hp = unit.maxHp; }
      }
      changes.push({ targetId: unit.id, stat, amount, currentHp: unit.currentHp, maxHp: unit.maxHp,
        def: unit.def, atk: unit.atk, died: !unit.alive });
    }
    events.push({ type: "aging-penalty", round: state.round, phaseRound: penalty.round,
      choiceId: penalty.choiceId, changes });
  }
}

export function simulateBattle(config = CHARACTER_DATA, random = Math.random, options = {}) {
  if (typeof config === "function") {
    random = config;
    config = CHARACTER_DATA;
  }
  const resuming = Boolean(options.resumeState);
  const state = resuming ? options.resumeState : initializeBattle(config, options);
  state.random = random;
  const events = resuming ? [...(options.previousEvents ?? [])]
    : state.battleStartEffects.map((effect) => ({ ...effect, attackerId: state.playerId }));
  if (!resuming) for (const unit of state.characters) for (const skillId of unit.skillBookEffects ?? []) {
    const book = SKILL_DATA[skillId];
    events.push({ type: "skill-book-opening", round: 0, targetId: unit.id,
      bookId: skillId, skillName: book.name, asset: book.battleEffectAsset });
  }
  if (!resuming) for (const unit of state.characters.filter((entry) => entry.alive && entry.extraPassiveSkillIds?.includes("hakari-book"))) {
    const roll = 1 + Math.floor(Math.min(.999999999999, Math.max(0, Number(random()) || 0)) * 6);
    const tier = [null,
      { atk: .05, crit: 0, reduction: 0, heal: 0, lifesteal: 0 },
      { atk: .05, crit: .05, reduction: 0, heal: 0, lifesteal: 0 },
      { atk: .05, crit: .10, reduction: .05, heal: 0, lifesteal: 0 },
      { atk: .05, crit: .10, reduction: .05, heal: .01, lifesteal: 0 },
      { atk: .10, crit: .15, reduction: .05, heal: .02, lifesteal: .10 },
      { atk: .20, crit: .20, reduction: .10, heal: .03, lifesteal: .15 },
    ][roll];
    unit.hakariBookRoll = roll;
    unit.hakariBookHealRatio = tier.heal;
    unit.atk += Math.floor(unit.atk * tier.atk);
    unit.critRateBonus = (unit.critRateBonus ?? 0) + tier.crit;
    unit.damageReductionBonus = (unit.damageReductionBonus ?? 0) + tier.reduction;
    unit.lifesteal = (unit.lifesteal ?? 0) + tier.lifesteal;
    events.push({ type: "hakari-book-roll", round: 0, targetId: unit.id, roll, atk: unit.atk,
      critBonus: tier.crit, damageReduction: tier.reduction, healRatio: tier.heal, lifesteal: tier.lifesteal });
  }
  if (state.agingSkillSuppression && !resuming)
    events.push({ type: "aging-suppression", round: 0, attackerId: "aging-devil" });
  state.eventSink = events;
  if (!resuming) applyTrialBattleStart(state, events, random);
  const fallingDevil = state.characters.find((unit) => unit.id === "falling-devil" && unit.alive);
  if (fallingDevil && !resuming) events.push({ type: "gravity-domain", round: 0, attackerId: fallingDevil.id,
    targets: state.characters.filter((unit) => unit.originalTeam === "ally")
      .map((unit) => ({ targetId: unit.id, entryPanelSpd: unit.entryPanelSpd, battleSpd: 1 })) });
  if (resuming) {
    const choice = resolveAgingChoice(state, options.agingChoice, random);
    if (!choice) throw new RangeError("A valid aging choice is required to resume the battle");
    events.push(choice);
  }
  let outcome = null;
  let resumeSameRound = resuming;
  while (!outcome) {
    if (!resumeSameRound) state.round += 1;
    resumeSameRound = false;
    for (const unit of state.characters) {
      enforceDebuffImmunity(unit);
      expireTimedStacks(state, unit, events);
    }
    advanceAncientChallenge(state);
    if (state.round === 6) for (const unit of state.characters.filter((entry) => entry.sealedCardPowerActive)) {
      unit.atk -= unit.sealedCardAttackBonus;
      unit.def -= unit.sealedCardDefenseBonus;
      unit.sealedCardPowerActive = false;
      events.push({ type: "sealed-card-power-end", round: state.round, targetId: unit.id,
        atk: unit.atk, def: unit.def });
    }
    // Hakari's repeated healing can create a stalemate against a high-defense party.
    // Bound synchronous pre-simulation so it cannot lock the battle UI.
    if (state.round > 80 && state.characters.some((unit) => unit.id === "hakari" && unit.alive)) {
      events.push({ type: "hakari-stalemate", round: state.round });
      outcome = "defeat";
      break;
    }
    if (state.agingSkillSuppression && AGING_CHOICE_ROUNDS.includes(state.round) &&
        state.characters.some((unit) => unit.id === "aging-devil" && unit.alive) &&
        !(state.agingResolvedRounds ?? []).includes(state.round)) {
      state.pendingAgingChoice = { type: "aging", round: state.round,
        grade: AGING_TREASURE_GRADES[state.round], treasureAvailable: eligibleAgingTreasures(state, state.round).length > 0 };
      return { events, outcome: null, rounds: state.round, pendingChoice: { ...state.pendingAgingChoice }, resumeState: state };
    }
    applyAgingPenalties(state, events);
    outcome = isBattleOver(state);
    if (outcome) break;
    for (const unit of state.characters.filter((entry) => entry.alive && entry.hakariBookHealRatio > 0)) {
      const healed = applyBattleHeal(unit, Math.floor(unit.maxHp * unit.hakariBookHealRatio));
      if (healed > 0) events.push({ type: "hakari-book-heal", round: state.round,
        targetId: unit.id, amount: healed, hpAfter: unit.currentHp });
    }
    const eternity = state.characters.find((unit) => unit.id === "eternity-devil" && unit.stageFourVariant && unit.alive);
    if (state.round === 9 && eternity && !eternity.stageFourBuffClearUsed) {
      eternity.stageFourBuffClearUsed = true;
      for (const unit of state.characters.filter((entry) => entry.team !== eternity.team && entry.alive)) {
        const cleared = clearSkillBuffs(unit);
        events.push({ type: "stage4-buff-clear", round: state.round, attackerId: eternity.id,
          targetId: unit.id, cleared });
      }
    }
    const hakari = state.characters.find((unit) => unit.id === "hakari" && unit.alive && unit.currentHp > 0);
    if (hakari) {
      if ((state.round - 1) % 3 === 0 && hakari.hakariLastRollRound !== state.round) {
        hakari.hakariLastRollRound = state.round;
        const roll = 1 + Math.floor(Math.min(.999999999999, Math.max(0, Number(random()) || 0)) * 6);
        const oldAttackBonus = hakari.hakariDiceAttackBonus ?? 0;
        const oldReduction = hakari.hakariDiceReduction ?? 0;
        const attackRatio = roll === 6 ? 1.5 : roll === 5 ? 1 : roll >= 3 ? .5 : .25;
        const baseAttack = hakari.atk - oldAttackBonus;
        hakari.hakariDiceAttackBonus = Math.floor(baseAttack * attackRatio);
        hakari.atk = baseAttack + hakari.hakariDiceAttackBonus;
        hakari.hakariDiceReduction = roll === 6 ? .5 : roll === 5 ? .25 : roll >= 3 ? .2 : 0;
        hakari.damageReductionBonus = Math.max(0, (hakari.damageReductionBonus ?? 0) - oldReduction + hakari.hakariDiceReduction);
        hakari.hakariDiceRoll = roll;
        hakari.hakariTrueDamage = roll === 6;
        if (roll >= 3) {
          hakari.bleedBatches = [];
          hakari.burnBatches = [];
          hakari.poisonBatches = [];
          for (const field of ["bleedStacks", "burnStacks", "poisonStacks", "gravityStacks", "gravityHealProgress", "bulletHoleStacks", "gunDevilBleedStacks", "nightGuyBurnStacks"])
            hakari[field] = 0;
          hakari.suffocating = false;
          hakari.stageFourHealReduced = false;
          hakari.delayedDamage = [];
          hakari.stunNextAction = false;
          hakari.silencedThroughRound = 0;
          hakari.frozenThroughRound = 0;
          hakari.weaknessRound = 0;
          hakari.gojoVulnerableUntilRound = 0;
        }
        events.push({ type: "hakari-roll", round: state.round, attackerId: hakari.id, roll,
          atk: hakari.atk, attackBonus: hakari.hakariDiceAttackBonus,
          damageReduction: hakari.hakariDiceReduction, jackpot: roll === 6 });
      }
      if (hakari.hakariLastRollRound === state.round && hakari.hakariLastHealRound !== state.round) {
        hakari.hakariLastHealRound = state.round;
        const before = hakari.currentHp;
        const healRatio = hakari.hakariDiceRoll === 6 ? .3 : hakari.hakariDiceRoll === 5 ? .2 : hakari.hakariDiceRoll >= 3 ? .1 : .05;
        applyBattleHeal(hakari, Math.floor(hakari.maxHp * healRatio));
        events.push({ type: "hakari-heal", round: state.round, attackerId: hakari.id,
          amount: hakari.currentHp - before, hpAfter: hakari.currentHp });
      }
    }
    const darkness = state.characters.find((unit) => unit.id === "darkness-devil" && unit.alive);
    if (darkness) {
      // Rounds 5–9, 15–19, ... are five full turns; the bonus ends at round 10/20.
      const active = state.round >= 5 && state.round % 10 >= 5;
      const bonus = Math.floor(darkness.entryPanelStats.atk * (active ? .5 : -.25));
      darkness.atk += bonus - (darkness.darknessPhaseBonus ?? 0);
      darkness.darknessPhaseBonus = bonus;
      if (!darkness.darknessPhaseInitialized || active !== Boolean(darkness.darknessPhaseActive)) {
        const initial = !darkness.darknessPhaseInitialized;
        darkness.darknessPhaseInitialized = true;
        darkness.darknessPhaseActive = active;
        events.push({ type: "darkness-phase", round: state.round, attackerId: darkness.id,
          active, initial, atk: darkness.atk });
      }
    }
    const gojo = state.characters.find((unit) => unit.id === "gojo" && unit.alive);
    if (gojo?.gojoDomainUntilRound && state.round > gojo.gojoDomainUntilRound) {
      gojo.gojoDomainUntilRound = 0;
      events.push({ type: "gojo-domain-end", round: state.round, attackerId: gojo.id });
    }
    if (state.round >= 2 && state.round <= 8 &&
        state.characters.some((unit) => unit.id === "eternity-devil" && unit.alive)) {
      events.push({ type: "eternity-growth", attackerId: "eternity-devil", round: state.round,
        scaleFactor: 1 + .3 * (state.round - 1) });
    }
    for (const character of state.characters.filter((unit) => unit.id === "might-guy" && unit.alive)) {
      character.spd = Math.min(800, character.spd + 100);
      events.push({ type: "might-guy-speed", attackerId: character.id, round: state.round, spd: character.spd });
    }
    for (const character of state.characters) if (character.elitePassiveId === "killer-queen" && character.alive)
      character.hpSnapshots.push({ round: state.round, hp: character.currentHp });
    // Summons join before this round's speed ordering and can act immediately.
    events.push(...summonAtRoundStart(state));
    events.push(...stageThreeRoundStart(state, random));
    resolveSilverBottle(state, events);
    if (state.forcedOutcome) { outcome = state.forcedOutcome; break; }
    const steamWave = triggerSteamWaveAtRoundStart(state);
    if (steamWave) events.push(steamWave);
    if (steamWave) syncTangSummons(state, events);
    outcome = isBattleOver(state);
    if (outcome) break;
    for (const character of state.characters) {
      if (character.roundLimitedSpdEffects?.length) {
        character.spd = Math.max(0, character.spdWithoutRoundEffects + character.roundLimitedSpdEffects
          .filter((effect) => state.round <= effect.roundsRemaining)
          .reduce((total, effect) => total + effect.amount, 0) + (character.eightGatesSpeedBonus ?? 0));
      }
      if (fallingDevil?.alive && character.originalTeam === "ally") character.spd = 1;
      if (character.alive && character.extraPassiveSkillIds?.includes("eight-gates")) {
        if (state.round <= 3) {
          character.eightGatesSpeedBonus = (character.eightGatesSpeedBonus ?? 0) + 30;
          character.spd += 30;
          events.push({ type: "eight-gates-speed", attackerId: character.id, round: state.round, spd: character.spd });
        } else if (state.round === 4 && !character.eightGatesChecked) {
          character.eightGatesChecked = true;
          const highestEnemySpd = Math.max(0, ...state.characters.filter((unit) => unit.team !== character.team && unit.alive).map((unit) => unit.spd));
          character.eightGatesExtraAction = character.spd > highestEnemySpd * 2;
          events.push({ type: "eight-gates-check", attackerId: character.id, round: state.round,
            spd: character.spd, highestEnemySpd, extraAction: character.eightGatesExtraAction });
        }
      }
    }
    const guy = state.characters.find((unit) => unit.id === "might-guy" && unit.nightGuyActive && unit.alive);
    if (guy) {
      const highestAllySpd = Math.max(0, ...state.characters.filter((unit) => unit.team !== guy.team && unit.alive).map((unit) => unit.spd));
      guy.nightGuyTripleActions = guy.spd >= highestAllySpd * 3;
    }
    for (const character of state.characters) {
      if (character.elitePassiveId === "mahito-domain" && character.elitePassiveActive && character.alive && character.elitePassiveLastRound < state.round) {
        character.atk += MAHITO_ATTACK_BONUS;
        character.elitePassiveLastRound = state.round;
        events.push({ type: "elite-passive-growth", attackerId: character.id, skillId: "mahito-domain", skillName: "自闭圆顿裹", attackBonus: MAHITO_ATTACK_BONUS, effectiveAtk: character.atk, round: state.round });
      }
    }
    for (const character of state.characters) {
      if ((character.defenseBuffUntilRound ?? -1) < state.round) character.defenseBuff = 0;
      if ((character.wukongDefenseBuffUntilRound ?? -1) < state.round) character.wukongDefenseBuff = 0;
    }
    let nightGuyActionIndex = 0;
    for (const orderedActor of getActionOrder(state)) {
      const attacker = state.characters.find((c) => c.id === orderedActor.id);
      if (!attacker?.alive || attacker.currentHp <= 0) continue;
      syncNineTailsPassive(attacker, state);
      if (isMahoraga(attacker)) continue;
      if (advanceRumblingUnit(state, attacker)) {
        outcome = isBattleOver(state);
        if (outcome) break;
        continue;
      }
      if (attacker.ancientStunActions > 0) {
        attacker.ancientStunActions -= 1;
        attacker.stunnedThisRound = state.round;
        events.push({ type: "trial-control-skip", targetId: attacker.id, round: state.round, reason: "眩晕" });
        continue;
      }
      if (attacker.founderGrab) continue;
      if (attacker.founderActive && (attacker.founderNextGrabRound ?? 0) <= state.round &&
          (attacker.silencedThroughRound ?? 0) < state.round && (attacker.frozenThroughRound ?? 0) < state.round &&
          !attacker.stunNextAction && !attacker.founderGrab) {
        const candidates = state.characters.filter((unit) => unit.team !== attacker.team && livingUnit(unit));
        const target = candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
        if (target) {
          attacker.founderGrab = { targetId: target.id, hits: 0, resolveRound: state.round + 4 };
          attacker.ancientStunActions = 3;
          if (canReceiveDebuff(target)) target.ancientStunActions = Math.max(target.ancientStunActions ?? 0, 3);
          emitAncient(state, "ancient-grab", attacker, { targetId: target.id, animation: "charge", label: "始祖尤弥尔抓住目标" });
          continue;
        }
      }
      if (attacker.founderActive) continue;
      if (attacker.heavenlyRestPending) {
        attacker.heavenlyRestPending = false;
        events.push({ type: "heavenly-rest", attackerId: attacker.id, round: state.round });
        continue;
      }
      if (attacker.tojiRestPending) {
        attacker.tojiRestPending = false;
        attacker.stunNextAction = false;
        attacker.tojiResting = true;
        events.push({ type: "toji-skip", attackerId: attacker.id, round: state.round,
          fatigued: true });
        attacker.tojiResting = false;
        events.push({ type: "toji-resume", attackerId: attacker.id, round: state.round });
        continue;
      }
      if ((attacker.frozenThroughRound ?? 0) >= state.round) {
        events.push({ type: "trial-control-skip", targetId: attacker.id, round: state.round, reason: "冻结" });
        continue;
      }
      if (attacker.stunNextAction) {
        attacker.stunNextAction = false;
        attacker.stunnedThisRound = state.round;
        events.push({ type: "trial-control-skip", targetId: attacker.id, round: state.round, reason: "眩晕" });
        continue;
      }
      if (attacker.id === "tang" && attacker.tangMeditating) continue;
      if (attacker.periodicPassive?.onlyPeriodicActions) continue;
      const hiddenPhaseRound = state.hiddenBoss && [GUN_DEVIL.id, YORU.id].includes(attacker.id)
        ? state.round - state.hiddenBoss.phaseStartedRound + 1 : null;
      const hiddenSkillTurn = hiddenPhaseRound != null && hiddenPhaseRound >= HIDDEN_BOSS_RULES.firstSkillPhaseRound &&
        (hiddenPhaseRound - HIDDEN_BOSS_RULES.firstSkillPhaseRound) % HIDDEN_BOSS_RULES.skillEveryRounds === 0;
      const selectedSkill = (attacker.silencedThroughRound ?? 0) >= state.round ||
          (darkness?.darknessPhaseActive && attacker.team === "ally") ? null
        : attacker.id === "gun-devil-ally" ? state.round % 2 === 1 ? attacker.skills?.[0] ?? null : null
        : hiddenPhaseRound != null ? hiddenSkillTurn ? attacker.skills?.[0] ?? null : null
          : triggeredSkill(attacker, random, state.round);
      if (attacker.id === "darkness-devil") {
        if (selectedSkill && attacker.darknessVanish) {
          attacker.darknessVanish = false;
          attacker.dodgeRateBonus -= .4;
          attacker.skillDodgeRateBonus -= .4;
          events.push({ type: "darkness-vanish-end", round: state.round, attackerId: attacker.id });
        }
        if (!selectedSkill) {
          if (!attacker.darknessVanish) {
            attacker.darknessVanish = true;
            attacker.dodgeRateBonus = (attacker.dodgeRateBonus ?? 0) + .4;
            attacker.skillDodgeRateBonus = (attacker.skillDodgeRateBonus ?? 0) + .4;
          }
          const beforeHp = attacker.currentHp;
          if (attacker.darknessPhaseActive)
            applyBattleHeal(attacker, Math.floor((attacker.maxHp - attacker.currentHp) * .25));
          events.push({ type: "darkness-vanish", round: state.round, attackerId: attacker.id,
            healed: attacker.currentHp - beforeHp, hpAfter: attacker.currentHp });
          continue;
        }
      }
      if (selectedSkill?.id === "gold-king-gourd") {
        const target = chooseTarget(state, attacker, random);
        const hit = resolveGoldGourd(state, attacker, target, selectedSkill);
        if (hit) { events.push(hit); resolveStageThreeDeaths(state, events); syncTangSummons(state, events); }
        outcome = isBattleOver(state);
        if (outcome) break;
        continue;
      }
      if (selectedSkill?.id === "swamp-poison-flask") {
        const targets = state.characters.filter((unit) => unit.team !== attacker.team && unit.alive && unit.currentHp > 0);
        const heals = [];
        for (const target of targets) if (canReceiveDebuff(target)) {
          addTimedStacks(state, target, "poison", selectedSkill.stacks);
          const applied = (attacker.swampPoisonApplied ??= Object.create(null));
          const alreadyApplied = applied[target.id] ?? 0;
          applied[target.id] = alreadyApplied + selectedSkill.stacks;
          if (attacker.stageFourVariant && Math.floor(applied[target.id] / 5) > Math.floor(alreadyApplied / 5)) {
            const healed = applyBattleHeal(attacker, Math.floor(attacker.maxHp * .2));
            if (healed) heals.push({ type: "stage4-swamp-heal", round: state.round,
              attackerId: attacker.id, amount: healed, hpAfter: attacker.currentHp, targetId: target.id });
          }
        }
        events.push({ type: "swamp-poison", round: state.round, attackerId: attacker.id,
          skillId: selectedSkill.id, skillName: selectedSkill.name,
          targets: targets.map((unit) => ({ id: unit.id, stacks: unit.poisonStacks })) }, ...heals);
        continue;
      }
      if (selectedSkill?.id === "noi-heal") {
        const healed = [];
        for (const unit of state.characters.filter((entry) => entry.team === attacker.team && entry.alive && entry.currentHp > 0)) {
          const amount = actionHealingBlocked(unit, state.round) ? 0 : applyBattleHeal(unit, (unit.maxHp - unit.currentHp) * selectedSkill.missingHpRatio);
          healed.push({ targetId: unit.id, amount, hpAfter: unit.currentHp });
        }
        events.push({ type: "stage3-heal", round: state.round, attackerId: attacker.id, skillName: selectedSkill.name, healed });
        continue;
      }
      if (attacker.id === "tang" && selectedSkill?.id === "journey-west") {
        events.push(createTangSummon(state, attacker, selectedSkill, random));
        continue;
      }
      if (attacker.tangSummonKind === "wukong" && selectedSkill?.id === "wukong-fate") {
        attacker.wukongSkillCasts = (attacker.wukongSkillCasts ?? 0) + 1;
        if (attacker.wukongSkillCasts % 2) {
          attacker.wukongReductionRound = state.round + 1;
          const summoner = state.characters.find((unit) => unit.id === attacker.summonerId && unit.alive);
          if (summoner) {
            summoner.wukongDefenseBuff = selectedSkill.summonerDefenseBonus;
            summoner.wukongDefenseBuffUntilRound = state.round + selectedSkill.summonerDefenseDurationRounds - 1;
          }
          events.push({ type: "wukong-charge", attackerId: attacker.id, round: state.round,
            reductionRound: attacker.wukongReductionRound, skillName: "天命人",
            summonerId: summoner?.id ?? null, defenseBonus: summoner?.wukongDefenseBuff ?? 0,
            defenseDurationRounds: selectedSkill.summonerDefenseDurationRounds,
            defenseUntilRound: summoner?.wukongDefenseBuffUntilRound ?? null });
        } else {
          const victims = state.characters.filter((unit) => unit.team !== attacker.team && unit.alive && unit.currentHp > 0);
          if (victims.length) {
            const summoner = state.characters.find((unit) => unit.id === attacker.summonerId);
            const trueDamage = Math.floor(selectedSkill.trueDamageBase + Math.max(0, summoner?.atk ?? 0) * selectedSkill.summonerAttackRatio);
            const primary = chooseTarget(state, attacker, random);
            for (const victim of victims) {
              const hit = resolveTrueDamageSkill(state, attacker, victim, selectedSkill, victim === primary ? trueDamage : Math.floor(trueDamage * .4));
              hit.round = state.round;
              hit.wukongTeleportAttack = true;
              grantTangSummonKillGrowth(state, attacker, victim, hit);
              events.push(hit);
              if (hit.targetDied) resolveAhFuDefeat(state, victim, events);
            }
            syncTangSummons(state, events);
            outcome = isBattleOver(state);
          }
        }
        if (outcome) break;
        continue;
      }
      if (selectedSkill?.id === "zhang-jiao-lightning") {
        const candidates = state.characters.filter((unit) => unit.alive && unit.currentHp > 0);
        const victim = candidates[Math.floor(Math.min(.999999999999, Math.max(0, Number(random()) || 0)) * candidates.length)];
        if (victim) {
          const hit = resolveTrueDamageSkill(state, attacker, victim, selectedSkill, selectedSkill.trueDamage);
          hit.round = state.round;
          events.push(hit);
          if (hit.targetDied) resolveAhFuDefeat(state, victim, events);
          syncTangSummons(state, events);
          outcome = isBattleOver(state);
        }
        if (outcome) break;
        continue;
      }
      if (selectedSkill?.effectType === "rewind") {
        events.push(...resolveBitesDust(state, attacker));
        outcome = isBattleOver(state);
        if (outcome) break;
        continue;
      }
      let skill = selectedSkill;
      let gojoDomainPending = false;
      let skillCastNumber = null;
      let gilgameshCast = null;
      if (skill?.id === "gilgamesh-enuma-elish") {
        gilgameshCast = (++attacker.gilgameshCasts - 1) % 4 + 1;
        const phase = skill.castPhases[gilgameshCast];
        if (gilgameshCast === 3) {
          const hpBefore = attacker.currentHp;
          attacker.currentHp = actionHealingBlocked(attacker, state.round) ? hpBefore : Math.min(attacker.maxHp, hpBefore + phase.selfHeal);
          events.push({ type: "gilgamesh-heal", round: state.round, attackerId: attacker.id,
            skillName: skill.name, castNumber: gilgameshCast, hpBefore,
            hpAfter: attacker.currentHp, healedAmount: attacker.currentHp - hpBefore });
          continue;
        }
        skill = { ...skill, ...phase };
      }
      if (skill?.id === "boros-meteor-burst") {
        skillCastNumber = ++attacker.meteorCasts;
        if (skillCastNumber % 2 === 0) skill = { ...skill, multiplier: skill.alternatingMultiplier };
      }
      if (skill?.id === "heracles-nine-heads" && attacker.currentHp < 1000)
        skill = { ...skill, multiplier: skill.multiplier * 2 };
      const target = skill?.lowestDefenseTarget
        ? state.characters.filter((unit) => unit.team !== attacker.team && unit.alive && unit.currentHp > 0)
          .sort((a, b) => combatDefense(a, state.round) - combatDefense(b, state.round) || a.rosterOrder - b.rosterOrder)[0]
        : ["odin-gungnir", "sukuna-open"].includes(skill?.id)
        ? (() => { const candidates = state.characters.filter((unit) => unit.team !== attacker.team && unit.alive && unit.currentHp > 0);
          return candidates[Math.floor(Math.min(.999999999999, Math.max(0, Number(random()) || 0)) * candidates.length)]; })()
        : chooseTarget(state, attacker, random);
      if (!target) break;
      if (attacker.id === "gojo" && skill?.id === "gojo-hollow") {
        attacker.gojoHollowCasts = (attacker.gojoHollowCasts ?? 0) + 1;
        gojoDomainPending = attacker.gojoHollowCasts === 3 && !attacker.gojoDomainUsed;
      }
      if (skill?.id === "naruto-multi-clone" && skill.cloneGain) {
        attacker.chakraClones += skill.cloneGain;
        events.push({ type: "evolution-clone-gain", attackerId: attacker.id, round: state.round,
          count: attacker.chakraClones, gained: skill.cloneGain });
      }
      if (skill?.id === "naruto-giant-rasengan") {
        attacker.giantRasenganCasts += 1;
        if (attacker.giantRasenganCasts % skill.burstEveryCasts === 0) skill = { ...skill, chakraBurst: true };
      }
      const allTargets = (skill?.id === "sukuna-open" && sukunaDomainActive(state, attacker)) || (attacker.id === YORU.id && !skill) || gilgameshCast === 2 || skill?.targetRule === "all_living" ||
        (attacker.trialPassive === "heracles" && !skill) ||
        (skill?.id === "boros-meteor-burst" && skillCastNumber % 2 === 0);
      const targets = allTargets
        ? state.characters.filter((entry) => entry.team !== attacker.team && entry.alive && entry.currentHp > 0)
        : [gilgameshCast === 4 && !(attacker.team === "enemy" && target.id === "eren" && target.tauntRounds?.includes(state.round))
          ? state.characters.filter((entry) => entry.team !== attacker.team && entry.alive && entry.currentHp > 0)
            .sort((a, b) => a.currentHp - b.currentHp || a.rosterOrder - b.rosterOrder)[0]
          : target];
      const faster = attacker.elitePassiveId === "toji-heavenly-restriction" && attacker.spd > target.spd;
      const tojiRule = SKILL_DATA["toji-heavenly-restriction"].levels[1];
      if (faster) attacker.fasterActions = Math.min(tojiRule.maxHits - 1, attacker.fasterActions + 1);
      const heavenly = attacker.extraPassiveSkillIds?.includes("heavenly-restriction-book");
      if (heavenly && attacker.spd > target.spd)
        attacker.heavenlyFasterActions = Math.min(3, attacker.heavenlyFasterActions + 1);
      const segmentCount = heavenly ? 1 + attacker.heavenlyFasterActions
        : attacker.elitePassiveId === "toji-heavenly-restriction"
        ? faster ? Math.min(tojiRule.maxHits, 1 + attacker.fasterActions) : 1 : targets.length;
      const yoruAoeCastId = attacker.id === YORU.id && !skill ? `${state.round}:${attacker.id}` : null;
      for (let index = 0; index < segmentCount; index += 1) {
        const struck = heavenly ? (targets[0]?.alive ? targets[0] : chooseTarget(state, attacker, random))
          : targets[attacker.elitePassiveId === "toji-heavenly-restriction" ? 0 : index];
        if (!struck?.alive || struck.currentHp <= 0) break;
        const event = gilgameshCast === 4
          ? resolveTrueDamageSkill(state, attacker, struck, skill, Math.floor(struck.maxHp * skill.trueDamageRatio))
          : executeAttack(state, attacker, struck, random, {
          skill: attacker.elitePassiveId === "toji-heavenly-restriction" || heavenly ? null : skill,
          segmentIndex: index + 1, segmentCount, skillCastNumber, gilgameshCast,
          borosSecondary: skill?.id === "boros-collapsing-star" && struck.id !== target.id,
        });
        if (!event) continue;
        if (skill?.id === "darkness-sever" && !event.dodged && canReceiveDebuff(struck)) {
          const stacks = 3;
          applyBleed(state, attacker, struck, stacks, "darkness-sever");
          event.bleedStacks = struck.bleedStacks;
          event.bleedStacksApplied = (event.bleedStacksApplied ?? 0) + stacks;
        }
        if (yoruAoeCastId) event.yoruAoeCastId = yoruAoeCastId;
        event.round = state.round;
        if (attacker.id === "might-guy" && attacker.nightGuyActive) {
          nightGuyActionIndex += 1;
          event.nightGuyStrikeIndex = attacker.nightGuyTripleActions ? nightGuyActionIndex : 1;
          event.nightGuyStrikeCount = attacker.nightGuyTripleActions ? 3 : 1;
        }
        if (skill?.id === "naruto-giant-rasengan" && skill.chakraBurst) event.chakraBurstVisual = true;
        if (gilgameshCast) event.gilgameshCast = gilgameshCast;
        grantTangSummonKillGrowth(state, attacker, struck, event);
        if (event.jinchurikiTriggered) events.push({ type: "passive-trigger", ...event.jinchurikiTriggered, attackerId: attacker.id });
        if (event.elitePassiveTriggered) events.push({ type: "elite-passive-trigger", ...event.elitePassiveTriggered, attackerId: attacker.id });
        events.push(event);
        if (attacker.id === "might-guy" && attacker.nightGuyActive && attacker.alive) {
      const cost = Math.max(1, Math.floor(attacker.maxHp * .01));
          attacker.currentHp = Math.max(0, attacker.currentHp - cost);
          const died = handleDeath(attacker);
          events.push({ type: "night-guy-cost", round: state.round, attackerId: attacker.id,
            amount: cost, currentHp: attacker.currentHp, died });
          if (died) break;
        }
        if (event.yoruCounterTriggered && attacker.alive) {
          const reflectedBase = Math.floor(event.yoruCounterPreventedDamage * .2);
          let reflected = reflectedBase;
          if (reflected > 0 && attacker.bulletHoleStacks > 0)
            reflected = Math.max(1, Math.floor(reflected * (1 + attacker.bulletHoleStacks * .1)));
          const before = attacker.currentHp;
          const shieldAbsorbed = Math.min(reflected, attacker.shieldHp ?? 0);
          attacker.shieldHp = Math.max(0, (attacker.shieldHp ?? 0) - shieldAbsorbed);
          applyTrialDamage(state, attacker, reflected - shieldAbsorbed, "attached");
          events.push({ type: "hidden-boss-counter", round: state.round, attackerId: struck.id,
            targetId: attacker.id, reflectedBase, actualDamage: before - attacker.currentHp,
            targetHp: attacker.currentHp, targetMaxHp: attacker.maxHp, targetShield: attacker.shieldHp,
            targetDied: handleDeath(attacker) });
        }
        const treasureHit = event.type === "attack" ? resolveNichirinBonus(state, attacker, struck, event) : null;
        if (treasureHit) events.push(treasureHit);
        let hpDamageEvent = null;
        if (attacker.id === "eren" && attacker.evolutionPhase === 2 && !attacker.apocalypseSwordOnly && event.type === "attack" &&
            event.actualDamage > 0 && !event.dodged) {
          hpDamageEvent = resolveAttackTitanHpDamage(state, attacker, struck, event.skilled ? "skill" : "normal");
          if (hpDamageEvent) events.push(hpDamageEvent);
        }
        resolveStageThreeDeaths(state, events);
        if (event.type === "attack" && event.actualDamage > 0 && attacker.alive &&
            struck.extraPassiveSkillIds?.includes("iron-bell") &&
            combatDefense(struck, state.round) > combatDefense(attacker, state.round)) {
          const requested = Math.floor(event.actualDamage * .5);
          const calculatedDamage = requested;
          const before = attacker.currentHp;
          const shieldAbsorbed = Math.min(calculatedDamage, attacker.shieldHp ?? 0);
          attacker.shieldHp = Math.max(0, (attacker.shieldHp ?? 0) - shieldAbsorbed);
          applyTrialDamage(state, attacker, calculatedDamage - shieldAbsorbed, "attached");
          events.push({ type: "normal-passive-reflect", round: state.round, attackerId: struck.id,
            targetId: attacker.id, skillId: "iron-bell", skillName: "金钟罩铁布衫",
            requested, calculatedDamage, targetDefense: combatDefense(attacker, state.round),
            actualDamage: before - attacker.currentHp, targetHp: attacker.currentHp,
            targetMaxHp: attacker.maxHp, targetShield: attacker.shieldHp, targetDied: handleDeath(attacker) });
          resolveStageThreeDeaths(state, events);
        }
        if (event.type === "attack" && attacker.skills?.some((entry) => entry.id === "kaneki-2000-14")) {
          const reactive = attacker.skills.find((entry) => entry.id === "kaneki-2000-14");
          attacker.attackActionHits += 1;
          if (attacker.attackActionHits % reactive.attacksPerTrigger === 0)
            attacker.reactiveCritDamageBonus = (attacker.reactiveCritDamageBonus ?? 0) + reactive.critDamagePerAttack;
        }
        if (event.type === "attack" && skill?.id === "naruto-giant-rasengan" && skill.chakraBurst && !event.dodged) {
          const burst = resolveChakraBurst(state, attacker, struck, skill, random);
          if (burst) events.push(burst);
        }
        if (event.type === "attack" && struck.reflectStartRound <= state.round &&
            state.round <= struck.reflectUntilRound && event.actualDamage > 0 && attacker.alive) {
          const before = attacker.currentHp;
          const reflected = calculateDamage({ atk: Math.floor(combatDefense(struck, state.round) * struck.reflectMultiplier) },
            { def: combatDefense(attacker, state.round) });
          const shield = Math.min(reflected, attacker.shieldHp ?? 0);
          attacker.shieldHp -= shield;
          const reflection = applyTrialDamage(state, attacker, reflected - shield, "attached");
          const reflectedDeath = handleDeath(attacker);
          events.push({ type: "attack", attackerId: struck.id, attackerTeam: struck.team, targetId: attacker.id,
            skillId: "eren-hardening", skillName: "硬质化反伤", skilled: true, attackKind: "skill",
            damage: reflection.dealt, actualDamage: before - attacker.currentHp,
            targetHp: attacker.currentHp, targetMaxHp: attacker.maxHp, targetDied: reflectedDeath,
            targetShield: attacker.shieldHp, attackerHp: struck.currentHp, round: state.round });
        }
        if (event.type === "attack" && event.actualDamage > 0 && struck.alive && attacker.alive &&
            struck.normalPassiveId === "dementor") {
          const requested = Math.floor(event.actualDamage * .05);
          const before = attacker.currentHp;
          const shieldAbsorbed = Math.min(requested, attacker.shieldHp ?? 0);
          attacker.shieldHp = Math.max(0, (attacker.shieldHp ?? 0) - shieldAbsorbed);
          applyTrialDamage(state, attacker, requested - shieldAbsorbed, "attached");
          events.push({ type: "normal-passive-reflect", round: state.round, attackerId: struck.id,
            targetId: attacker.id, requested, actualDamage: before - attacker.currentHp,
            targetHp: attacker.currentHp, targetMaxHp: attacker.maxHp,
            targetShield: attacker.shieldHp, targetDied: handleDeath(attacker) });
        }
        if (event.type === "attack" && event.actualDamage > 0 && struck.alive && attacker.alive &&
            struck.normalPassiveId === "teruhashi" && random() < .2) {
          attacker.stunNextAction = true;
          events.push({ type: "normal-passive-stun", round: state.round, attackerId: struck.id,
            targetId: attacker.id });
        }
        if (event.type === "attack" && event.damageSkillTriggered && struck.alive) {
          const reactive = struck.skills?.find((entry) => entry.id === "kaneki-2000-14");
          if (reactive?.counterDamageEvery && struck.damageTakenHits % reactive.counterDamageEvery === 0) {
            const victim = chooseTarget(state, struck, random);
            if (victim) {
              const counter = executeAttack(state, struck, victim, random, { skill: {
                id: "kaneki-2000-14-counter", name: "2000-14", chance: 1, multiplier: 1,
                effectType: "damage", attackType: "melee" } });
              if (counter) { counter.round = state.round; events.push(counter); }
            }
          }
        }
        if (event.targetDied) resolveAhFuDefeat(state, struck, events);
        syncTangSummons(state, events);
        if (attacker.elitePassiveId === "toji-heavenly-restriction") attacker.tojiTotalPunches = (attacker.tojiTotalPunches ?? 0) + 1;
        if (attacker.elitePassiveId === "toji-heavenly-restriction" &&
            (attacker.stageFourVariant ? attacker.tojiTotalPunches >= (attacker.tojiFatigueAtHit ?? 8)
              : index + 1 >= tojiRule.fatigueAtHit) && !attacker.tojiFatigued) {
          attacker.tojiFatigued = true;
          events.push({ type: "toji-fatigue", attackerId: attacker.id, round: state.round,
            name: "出拳太快有点累了" });
        }
        const jasonHit = event.type === "attack" ? resolveJasonBonus(state, attacker, struck, event) : null;
        if (jasonHit) events.push(jasonHit);
        if (["shadow-clone-rush", "naruto-multi-clone"].includes(skill?.id) && skill.splashRatio && !event.dodged) {
          for (const splash of resolveCloneSplash(state, attacker, event, skill, random)) {
            events.push(splash);
            const splashTarget = state.characters.find((unit) => unit.id === splash.targetId);
            const splashTreasure = splashTarget && resolveNichirinBonus(state, attacker, splashTarget, splash);
            if (splashTreasure) events.push(splashTreasure);
            if (attacker.id === "eren" && attacker.evolutionPhase === 2 && !attacker.apocalypseSwordOnly && splash.actualDamage > 0 && !splash.dodged) {
              const hpDamage = resolveAttackTitanHpDamage(state, attacker, splashTarget, "skill");
              if (hpDamage) events.push(hpDamage);
            }
            if (splash.targetDied) {
              const defeated = state.characters.find((unit) => unit.id === splash.targetId);
              if (defeated) resolveAhFuDefeat(state, defeated, events);
            }
          }
        }
        const targetDied = event.targetDied || hpDamageEvent?.targetDied || jasonHit?.targetDied || treasureHit?.targetDied;
        if (targetDied) resolveAhFuDefeat(state, struck, events);
        if (targetDied) resolveStageThreeDeaths(state, events);
        if (targetDied && state.characters.find((character) => character.id === event.targetId)?.escapeAsset) {
          const escaped = state.characters.find((character) => character.id === event.targetId);
          events.push({ type: "elite-escape", targetId: escaped.id, name: escaped.name, asset: escaped.escapeAsset, round: state.round });
        }
        const c0Charge = recordC0Action(state, event);
        if (c0Charge) events.push(c0Charge);
        if (targetDied && state.c0 && event.targetId === state.c0.bossId) {
          const c0Explosion = detonateC0(state);
          if (c0Explosion) {
            events.push(c0Explosion);
            // The blast can kill Tang while his summon survives. Dismiss the
            // summon before deciding whether any player character remains.
            syncTangSummons(state, events);
          }
        }
        outcome = isBattleOver(state);
        if (outcome || (attacker.elitePassiveId === "toji-heavenly-restriction" && targetDied)) break;
      }
      if (gojoDomainPending && attacker.alive) {
        attacker.gojoDomainUsed = true;
        attacker.gojoDomainUntilRound = state.round + 19;
        const restored = applyBattleHeal(attacker, (attacker.maxHp - attacker.currentHp) * .3);
        for (const unit of state.characters) if (unit !== attacker && unit.alive && canReceiveDebuff(unit)) unit.stunNextAction = true;
        events.push({ type: "gojo-domain", round: state.round, attackerId: attacker.id,
          untilRound: attacker.gojoDomainUntilRound, restored,
          stunnedIds: state.characters.filter((unit) => unit !== attacker && unit.alive && canReceiveDebuff(unit)).map((unit) => unit.id) });
      }
      if (attacker.elitePassiveId === "toji-heavenly-restriction" && attacker.tojiFatigued && attacker.alive && !outcome) {
        attacker.tojiRestPending = true;
        events.push({ type: "toji-rest-ready", attackerId: attacker.id, round: state.round });
      }
      if (heavenly && segmentCount >= 4 && attacker.alive && !outcome) {
        attacker.heavenlyRestPending = true;
        events.push({ type: "heavenly-rest-ready", attackerId: attacker.id, round: state.round });
      }
      if (outcome) break;
    }
    if (outcome) break;
    const tang = state.characters.find((unit) => unit.id === "tang" && unit.team === "ally");
    if (tang?.alive && tang.tangMeditating) {
      const companion = state.characters.find((unit) => unit.id === tang.tangActiveSummonId && unit.alive);
      if (companion && state.round > (Number(tang.tangSummonStartRound) || 0)) {
        tang.tangMeditationRounds = (tang.tangMeditationRounds ?? 0) + 1;
        const dharma = tang.skills?.find((skill) => skill.id === "tang-boundless-dharma");
        if (dharma && tang.tangMeditationRounds % dharma.meditationRounds === 0) {
          const changes = [];
          for (const enemy of state.characters.filter((unit) => unit.team !== tang.team && unit.alive)) {
            const applied = Math.min(dharma.enemyAttackStep, dharma.attackCap - (enemy.dharmaEnemyAttackPenalty ?? 0), enemy.atk);
            enemy.atk -= applied;
            enemy.dharmaEnemyAttackPenalty = (enemy.dharmaEnemyAttackPenalty ?? 0) + applied;
            changes.push({ targetId: enemy.id, attackChange: -applied });
          }
          if (dharma.allyAttackStep) for (const ally of state.characters.filter((unit) => unit.team === tang.team && unit.alive)) {
            const applied = Math.min(dharma.allyAttackStep, dharma.attackCap - (ally.dharmaAllyAttackBonus ?? 0));
            ally.atk += applied;
            ally.dharmaAllyAttackBonus = (ally.dharmaAllyAttackBonus ?? 0) + applied;
            changes.push({ targetId: ally.id, attackChange: applied });
          }
          if (dharma.teamShield) for (const ally of state.characters.filter((unit) => unit.team === tang.team && unit.alive)) {
            ally.shieldHp = Math.max(ally.shieldHp ?? 0, Math.floor(tang.atk * .5));
            changes.push({ targetId: ally.id, shieldHp: ally.shieldHp });
          }
          events.push({ type: "evolution-dharma", round: state.round, attackerId: tang.id,
            skillName: dharma.name, changes });
        }
        if (tang.tangMeditationRounds % 3 === 0) {
          const victim = chooseTarget(state, tang, random);
          if (victim) {
            const special = { ...SKILL_DATA["tang-meditation-strike"], ...SKILL_DATA["tang-meditation-strike"].levels[1], level: 1 };
            const hit = executeAttack(state, tang, victim, random, { skill: special });
            if (hit) {
              hit.round = state.round;
              if (hit.targetDied && hit.actualDamage > 0) {
                hit.tangChantHeal = actionHealingBlocked(tang, state.round)
                  ? 0 : applyBattleHeal(tang, 100);
                hit.healedAmount += hit.tangChantHeal;
                hit.attackerHp = tang.currentHp;
              }
              events.push(hit);
              syncTangSummons(state, events);
            }
            outcome = isBattleOver(state);
            if (outcome) break;
          }
        }
      }
    }
    events.push(...detonateDueBombs(state));
    resolveStageThreeDeaths(state, events);
    syncTangSummons(state, events);
    outcome = isBattleOver(state);
    if (outcome) break;
    events.push(...resolveTrialRoundEnd(state));
    resolveStageThreeDeaths(state, events);
    syncTangSummons(state, events);
    outcome = isBattleOver(state);
    if (outcome) break;
    const domainOwner = state.characters.find((unit) => unit.id === "gojo" && unit.team === "ally" &&
      unit.alive && unit.gojoDomainUntilRound >= state.round);
    if (domainOwner) {
      for (const target of state.characters.filter((unit) => unit.team !== domainOwner.team &&
        unit.alive && unit.currentHp > 0 && unit.currentHp < unit.maxHp * .1)) {
        const damage = target.currentHp;
        target.currentHp = 0;
        handleDeath(target);
        events.push({ type: "gojo-domain-execute", round: state.round, attackerId: domainOwner.id,
          targetId: target.id, actualDamage: damage, targetHp: 0, targetDied: true });
      }
      resolveStageThreeDeaths(state, events);
      outcome = isBattleOver(state);
      if (outcome) break;
    }
    events.push(...state.gravityHealEvents.splice(0));
    events.push(...resolveFallingRoundEnd(state));
    syncTangSummons(state, events);
    outcome = isBattleOver(state);
    if (outcome) break;
    if (state.round === 5 && state.characters.some((unit) => unit.normalPassiveId === "gollum" && unit.alive)) {
      events.push({ type: "normal-passive-gollum", round: state.round, amount: 3 });
    }
    events.push(...advanceBorosRound(state));
    const expiredShield = expireArmoredShieldAtRoundEnd(state);
    if (expiredShield) events.push(expiredShield);
    for (const character of state.characters) if (character.tauntRounds?.length)
      character.tauntRounds = character.tauntRounds.filter((round) => round > state.round);
  }
  const tangAtEnd = state.characters.find((unit) => unit.id === "tang" && unit.team === "ally");
  for (const unit of state.characters.filter((entry) => entry.controlledByMakima)) {
    unit.team = unit.originalTeam;
    unit.controlledByMakima = false;
  }
  if (tangAtEnd?.tangRepeatedWukongAtkBonus) {
    tangAtEnd.atk -= tangAtEnd.tangRepeatedWukongAtkBonus;
    tangAtEnd.tangRepeatedWukongAtkBonus = 0;
  }
  events.push({ type: "battle-end", outcome, round: state.round, c0Damage: state.c0 ? state.c0.completedRounds * state.c0.damagePerRound : 0, c0Detonated: state.c0?.detonated ?? false });
  return { events, outcome, rounds: state.round, c0: state.c0 ? { ...state.c0 } : null, finalCharacters: state.characters.map((character) => ({ ...character })) };
}

export function advanceBorosRound(state) {
  const events = [];
  for (const character of state.characters) {
    if (!character.alive || !character.phaseSkills || state.round <= character.borosEnteredRound || state.round <= character.borosLastGrowthRound) continue;
    if (character.borosPhase === 2) {
      character.spd += 10;
      character.borosLastGrowthRound = state.round;
      events.push({ type: "boros-round-speed", round: state.round, targetId: character.id,
        speedBonus: 10, effectiveSpd: character.spd });
    } else if (character.borosPhase === 3) {
      character.atk += 30;
      character.borosLastGrowthRound = state.round;
      events.push({ type: "boros-round-growth", round: state.round, targetId: character.id,
        attackBonus: 30, effectiveAtk: character.atk });
    }
  }
  return events;
}

export function restartBattle() {
  return initializeBattle();
}
