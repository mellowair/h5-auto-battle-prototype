import { ADVENTURE_EVENTS, CAMPAIGN_BATTLES, CHARACTER_DATA, DEIDARA_ANIMATIONS, ELITE_ENEMY_DATA, EVENT_ENEMY_DATA, NORMAL_ENEMY_APPEARANCES, PLAYABLE_CHARACTERS, STAGE_TWO_BOSS_DATA, STAGE_TWO_NORMAL_ENEMY_TIERS, STAGE_THREE_BOSS_DATA, STAGE_THREE_MINIONS, STAGE_THREE_NORMAL_ENEMY_TIERS, STARTING_CHARACTERS, TRIAL_ENEMY_DATA } from "./characters.js";
import { evolvedBattlePresentation } from "./evolvedVisuals.js";
import { fragmentCount, GUN_DEVIL, HIDDEN_BOSS_RULES } from "./hiddenBoss.js";
import { STAGE_FOUR_BOSS, STAGE_FOUR_ENEMY_STATS, getStageFourUnit, pickStageFourUnits, stageFourBattle } from "./stageFour.js";
import { ownsPartyTreasure, partyCapacity, recruitPartyMember as recruitPartyMemberInternal } from "./partyRecruitment.js";
import { activateVipCard, buyShopItem as buyShopItemInternal, essenceRewardForBattle, generateShopInventory, previewShopItem, registerShopEntry } from "./shop.js";
import { GIANT_SPINAL_FLUID, GUN_DEVIL_FRAGMENT, SKILL_DATA, TREASURE_DATA } from "./skills.js";
import { SHOP_RULES } from "./shopConfig.js";
import { grantSealedLimb } from "./sealedCard.js";
import { createSeededRandom, generateRouteMap, ROUTE_MAP_FINAL_STEP } from "./routeMap.js";
import {
  applyAdventureBattleBonusReward, applyAdventureBattleStatReward, applyBattleBonusReward, applyPassiveBookStats,
  advanceTemporaryEffectsAfterBattle, applyAdventurePartyOutcome, applyBattleStatReward, chooseAdventureEventId, completeAdventureBattle, createAdventureEventResult,
  canDeclineNewSkill, createBattleRewardOffer, createRunCharacterState, getAvailableAdventureEventIds, getCampfireOptions, getSkillAtLevel,
  getTemporaryCombatModifiers, getTemporaryEffects, getTreasureCombatModifiers, getUnlearnedActiveSkills, getUpgradeableSkills, getSkillTrainingChoices, grantGiantSpinalFluid, grantEliteSukunaFinger, grantGunDevilFragment, grantAdventureSpecialReward, grantEventTreasure, grantQuinque, claimTreasure, learnActiveSkill, upgradeActiveSkill,
  createStatUpgradeChoices, applyStatUpgrade, healRunCharacter, hasStoneMask, resolveAdventureEvent, resolveCampfire, startAdventureBattle, upgradePassiveSkill,
} from "./progression.js";
import { ATTRIBUTE_UPGRADES } from "./skills.js";
import { TRIAL_TASKS, TRIAL_RULES, createTrialState, startTrialTask, completeTrialTask, pickTrialEnemies, odinWeakestPointStat } from "./trial.js";
import { evolveTrialParty, chooseEvolutionUpgrade, evolutionDisplayName } from "./evolution.js";
export { chooseEvolutionUpgrade };

import { ANCIENT_CHALLENGES, ANCIENT_UNITS, hiddenChallengeAvailable, reduceForTreasures, treasureCount } from "./ancientChallenges.js";

const enemyTemplates = new Map(CHARACTER_DATA.filter((character) => character.team === "enemy").map((character) => [character.id, character]));
const ROUTE_LENGTH = ROUTE_MAP_FINAL_STEP;
// Balance adjustment for ordinary route battles in the first two stages only.
const EARLY_NORMAL_ENEMY_STAT_SCALE = 0.9;
const DINA_STAGE_GROWTH = 0.3;

function applyVictoryTreasureGrowth(campaign) {
  const battleId = campaign.currentBattle?.id ?? campaign.activeNode?.id;
  if (!battleId) return;
  for (const id of campaign.partyIds) {
    const member = campaign.partyStates[id];
    if (!member) continue;
    for (const effect of member.permanentEffects ?? []) {
      if (effect.id === "rock_lee_weights") {
        const key = `rock-lee-win:${effect.sourceId}:${battleId}`;
        if (member.consumedActions.includes(key)) continue;
        member.consumedActions.push(key);
        const gain = Math.min(10, Math.max(0, 100 - (effect.weightVictorySpdGain ?? 0)));
        member.spd += gain;
        effect.weightVictorySpdGain = (effect.weightVictorySpdGain ?? 0) + gain;
        effect.spd = (effect.spd ?? 0) + gain;
      }
      if (effect.id === "hogyoku_fragment" &&
          (campaign.currentBattle?.type === "elite" || campaign.activeNode?.resolution === "elite") &&
          (effect.eliteTriggers ?? 0) < 10) {
        const key = `hogyoku-elite:${effect.sourceId}:${battleId}`;
        if (member.consumedActions.includes(key)) continue;
        member.consumedActions.push(key);
        effect.eliteTriggers = (effect.eliteTriggers ?? 0) + 1;
        const stat = ["maxHp", "atk", "def", "spd"][Math.floor(campaign.random() * 4)];
        const amount = stat === "maxHp" ? 100 : 10;
        effect[stat] = (effect[stat] ?? 0) + amount;
        (effect.hogyokuHistory ??= []).push({ battleId, stageId: campaign.stageId, stat, amount });
        for (const recipientId of campaign.partyIds) {
          const recipient = campaign.partyStates[recipientId];
          if (!recipient) continue;
          recipient[stat] += amount;
          recipient.permanentEffects.push({ id: "hogyoku_growth", name: "崩玉碎片成长", sourceId: key,
            sourceLabel: `${campaign.currentBattle.title ?? "精英"}战斗奖励`, stageId: campaign.stageId, [stat]: amount });
        }
      }
    }
  }
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  campaign.playerHp = campaign.runCharacterState.currentHp;
}

function recordMoonlightRest(campaign) {
  if (!ownsPartyTreasure(campaign, "moonlight_box")) return;
  const box = campaign.moonlightBox ??= { rests: 0, copies: 0 };
  box.rests += 1;
  if (box.rests < 3) return;
  box.rests = 0;
  box.copies += 1;
}

function withTreasureCopies(action) {
  return (campaign, ...args) => {
    const box = campaign?.moonlightBox;
    if (!box?.copies || !ownsPartyTreasure(campaign, "moonlight_box")) return action(campaign, ...args);
    const before = new Set(Object.values(campaign.partyStates).flatMap((member) => member.permanentEffects ?? []));
    const result = action(campaign, ...args);
    if (!result) return result;
    for (const member of Object.values(campaign.partyStates)) {
      const acquired = member.permanentEffects.filter((effect) => !before.has(effect) && !effect.moonlightChecked);
      for (const effect of acquired) {
        if (!box.copies) break;
        const item = TREASURE_DATA[effect.id] ?? [GIANT_SPINAL_FLUID, GUN_DEVIL_FRAGMENT].find((entry) => entry.id === effect.id);
        if (!item || item.unique || item.rewardPool === false || effect.moonlightCopy) continue;
        const sourceId = `moonlight:${effect.sourceId}:${effect.id}`;
        const copy = grantEventTreasure(member, sourceId, effect.id, effect.stageId ?? campaign.stageId, "月光宝盒");
        effect.moonlightChecked = true;
        if (!copy) continue;
        member.permanentEffects.at(-1).moonlightCopy = true;
        if (["vip_card", "premium_vip_card"].includes(effect.id)) activateVipCard(campaign, effect.id);
        box.copies -= 1;
      }
    }
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    campaign.playerHp = campaign.runCharacterState.currentHp;
    return result;
  };
}

function applyRadarEssenceGrowthImpl(campaign, amount) {
  const gained = Math.max(0, Math.floor(amount ?? 0));
  const rewards = [];
  const rarePool = [...new Map([GIANT_SPINAL_FLUID, GUN_DEVIL_FRAGMENT,
    ...Object.values(TREASURE_DATA).filter((item) => item.grade === "rare" && item.rewardPool !== false)]
    .map((item) => [item.id, item])).values()];
  if (!rarePool.length) return rewards;
  for (const id of campaign.partyIds ?? []) {
    const member = campaign.partyStates?.[id];
    if (!member) continue;
    for (const effect of [...(member.permanentEffects ?? [])].filter((entry) => entry.id === "dragon_radar")) {
      if (!effect.initialRewardGranted) {
        if (!campaign.radarInitialRewardGranted) {
          const treasure = rarePool[Math.min(rarePool.length - 1, Math.floor(campaign.random() * rarePool.length))];
          const sourceId = `dragon-radar:${effect.sourceId}:initial`;
          if (grantEventTreasure(member, sourceId, treasure.id, campaign.stageId, "龙珠雷达获得奖励")) {
            rewards.push({ characterId: id, treasureId: treasure.id, name: treasure.name, sourceId });
            campaign.radarInitialRewardGranted = true;
          }
        }
        effect.initialRewardGranted = true;
      }
      effect.essenceProgress = (effect.essenceProgress ?? 0) + gained;
      let batchPool = [...rarePool];
      while (effect.essenceProgress >= 20) {
        if (!batchPool.length) batchPool = [...rarePool]; // Pool shortage starts a new draw cycle.
        const index = Math.min(batchPool.length - 1, Math.floor(campaign.random() * batchPool.length));
        const [treasure] = batchPool.splice(index, 1);
        const next = (effect.essenceRewardsGranted ?? 0) + 1;
        const sourceId = `dragon-radar:${effect.sourceId}:${next}`;
        const awarded = grantEventTreasure(member, sourceId, treasure.id, campaign.stageId, "龙珠雷达精华奖励");
        if (!awarded) break;
        effect.essenceProgress -= 20;
        effect.essenceRewardsGranted = next;
        rewards.push({ characterId: id, treasureId: treasure.id, name: treasure.name, sourceId });
      }
    }
  }
  campaign.lastRadarRewards = [...(campaign.lastRadarRewards ?? []), ...rewards];
  campaign.playerMaxHp = campaign.runCharacterState?.maxHp ?? campaign.playerMaxHp;
  campaign.playerHp = campaign.runCharacterState?.currentHp ?? campaign.playerHp;
  return rewards;
}

export function getDragonRadarOffer(campaign) { return campaign?.pendingRadarOffers?.[0] ?? null; }

function claimDragonRadarOfferImpl(campaign, treasureId) {
  const offer = getDragonRadarOffer(campaign);
  if (!offer?.choices.includes(treasureId)) return false;
  const member = campaign.partyStates?.[offer.ownerId];
  const treasure = TREASURE_DATA[treasureId];
  if (!member || !treasure || treasure.grade !== "common") return false;
  const sourceId = `${offer.sourceId}:reward`;
  // The radar reuses the King's Treasury settlement and its fixed common treasure values.
  const record = { eventId: "kings_treasury", status: "awaiting_treasure", data: {
    stageId: campaign.stageId, treasureOffer: { tier: "small", choices: offer.choices, claimed: false } } };
  campaign.runCharacterState.eventResults[sourceId] = record;
  const result = claimTreasure(campaign.runCharacterState, sourceId, treasureId, member, offer.ownerId);
  if (!result) { delete campaign.runCharacterState.eventResults[sourceId]; return false; }
  const effect = member.permanentEffects.at(-1);
  if (effect?.sourceId === sourceId) effect.sourceLabel = "龙珠雷达旧存档待领奖励";
  campaign.pendingRadarOffers.shift();
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  return result;
}
export const STAGE_TWO_STAT_UPGRADES = Object.freeze([
  { id: "maxHp", name: "最大生命 +100", value: 100 },
  { id: "atk", name: "攻击 +10", value: 10 },
  { id: "def", name: "防御 +10", value: 10 },
  { id: "spd", name: "速度 +10", value: 10 },
]);

const ROUTE_ENEMY_GROWTH = {
  normal: [
    { minStep: 1, maxStep: 2, hp: 0.8, atk: 0.8, def: 0.8 },
    { minStep: 3, maxStep: 5, hp: 1, atk: 1, def: 1 },
    { minStep: 6, maxStep: 8, hp: 1.25, atk: 1.15, def: 1.1 },
    { minStep: 9, maxStep: Infinity, hp: 1.4, atk: 1.2, def: 1.15 },
  ],
  elite: [
    { minStep: 1, maxStep: 2, hp: 0.9, atk: 0.9, def: 0.9 },
    { minStep: 3, maxStep: 5, hp: 1, atk: 1, def: 1 },
    { minStep: 6, maxStep: 8, hp: 1.15, atk: 1.1, def: 1.05 },
    { minStep: 9, maxStep: Infinity, hp: 1.25, atk: 1.15, def: 1.1 },
  ],
};
// Stage two uses the same bands with a stage-local index. The final band caps
// later local steps, including 10–14, without inventing another multiplier.
export const STAGE_TWO_GROWTH = ROUTE_ENEMY_GROWTH;

export function getRouteEnemyGrowth(type, step, stageId = 1) {
  if (type === "boss") return { hp: 1, atk: 1, def: 1 };
  const tier = type === "elite" ? "elite" : "normal";
  const bands = ROUTE_ENEMY_GROWTH[tier];
  const band = bands.find((entry) => step >= entry.minStep && step <= entry.maxStep);
  if (!band) throw new RangeError(`No ${tier} enemy growth band for stage ${stageId}, local step ${step}`);
  return { hp: band.hp, atk: band.atk, def: band.def };
}

export function getStageTwoNormalEnemyStats(enemyId, localStep) {
  if (!Number.isInteger(localStep) || localStep < 1 || !["guard", "mage"].includes(enemyId))
    throw new RangeError(`Invalid stage-two normal enemy or local step: ${enemyId}, ${localStep}`);
  return STAGE_TWO_NORMAL_ENEMY_TIERS.find((tier) => localStep <= tier.maxStep)[enemyId];
}

export function getStageThreeNormalEnemyStats(enemyId, localStep) {
  if (!Number.isInteger(localStep) || localStep < 1 || !["guard", "mage"].includes(enemyId))
    throw new RangeError(`Invalid stage-three normal enemy or local step: ${enemyId}, ${localStep}`);
  return STAGE_THREE_NORMAL_ENEMY_TIERS.find((tier) => localStep <= tier.maxStep)[enemyId];
}

function legalChildren(campaign) {
  const current = campaign.routeMap.nodes.find((node) => node.id === campaign.routeMap.currentNodeId);
  if (!current) return [];
  const byId = new Map(campaign.routeMap.nodes.map((node) => [node.id, node]));
  const children = current.nextNodeIds.map((id) => byId.get(id)).filter(Boolean);
  return campaign.consecutiveWithoutBattle >= 2
    ? children.filter((node) => ["battle", "elite", "demon", "shop"].includes(node.type))
    : children;
}

function generateRouteOptions(campaign) {
  const children = legalChildren(campaign);
  if (campaign.runCharacterState && children.some((node) => node.type === "question") &&
    !(campaign.stageId === 3 && !campaign.chapter3FirstEncounterAssigned) &&
    !getAvailableAdventureEventIds(campaign.runCharacterState, campaign.step,
      campaign.partyIds.map((id) => campaign.partyStates[id]), campaign.stageId).length) {
    // A question node must never point to an exhausted event pool.
    for (const node of children) if (node.type === "question") node.type = "battle";
  }
  campaign.routeMap.nodes.forEach((node) => {
    if (node.status === "pending") node.status = "locked";
  });
  children.forEach((node) => {
    if (node.status === "locked") node.status = "pending";
  });
  campaign.routeOptions = children;
  campaign.status = "route";
}

function encounterFor(campaign, type, node, forcedEncounterId = null) {
  const step = campaign.step;
  if (campaign.stageId === 4) {
    const random = createSeededRandom(`stage4:${campaign.routeMap.seed}:${node.id}`);
    campaign.stageFourEncounterHistory ??= [];
    const units = pickStageFourUnits(type, campaign.stageFourEncounterHistory, random);
    campaign.stageFourEncounterHistory.push(...units.map((unit) => unit.id));
    return stageFourBattle(units, type === "elite" ? "elite" : "normal", campaign.battleNumber + 1, step);
  }
  if (type === "elite") {
    const pool = ELITE_ENEMY_DATA.filter((entry) => (entry.stageId ?? 1) === campaign.stageId);
    const encounterIds = [...new Set(pool.map((entry) => entry.eliteEncounterId ?? entry.id))];
    if (forcedEncounterId && !encounterIds.includes(forcedEncounterId)) throw new RangeError(`unknown stage-two elite: ${forcedEncounterId}`);
    if (!encounterIds.length) throw new RangeError(`No elite encounter for stage ${campaign.stageId}`);
    campaign.eliteEncounterHistory ??= [];
    const unseen = encounterIds.filter((id) => !campaign.eliteEncounterHistory.includes(id));
    const candidates = unseen.length ? unseen : encounterIds;
    const encounterId = forcedEncounterId ?? candidates[Math.min(candidates.length - 1, Math.floor(Math.max(0, Math.min(0.999999999, campaign.random())) * candidates.length))];
    campaign.eliteEncounterHistory.push(encounterId);
    const enemies = pool.filter((entry) => (entry.eliteEncounterId ?? entry.id) === encounterId);
    const title = enemies.map((entry) => entry.name).join(" + ");
    return {
      number: campaign.battleNumber + 1, step, type: "elite", eliteId: encounterId,
      title: `精英遭遇：${title}`, location: "精英遭遇地点", description: `${title}挡住了去路。`,
      enemies: enemies.map((entry) => entry.id),
      enemyNames: Object.fromEntries(enemies.map((entry) => [entry.id, entry.name])),
      enemyBaseStats: Object.fromEntries(enemies.map((entry) => [entry.id, { hp: entry.hp, atk: entry.atk, def: entry.def, spd: entry.spd }])),
      enemyGrowthExemptIds: enemies.map((entry) => entry.id),
    };
  }
  if (campaign.stageId >= 2) {
    const random = createSeededRandom(`stage2-normal:${campaign.routeMap.seed}:${node.id}`);
    const frontPool = campaign.stageId === 3
      ? ["bull_king", "headless_knight", "anubis"]
      : ["lubu", "dementor", "deep_sea_king"];
    const backPool = campaign.stageId === 3 ? ["shiji", "loki", "medusa"] : ["jack", "teruhashi", "gollum"];
    const pick = (pool) => pool[Math.floor(random() * pool.length)];
    const single = campaign.stageId === 2 && campaign.stageStep <= 4;
    const useFront = !single || random() < .5;
    const useBack = !single || !useFront;
    const enemies = [...(useFront ? ["guard"] : []), ...(useBack ? ["mage"] : [])];
    const enemyAppearanceIds = { ...(useFront ? { guard: pick(frontPool) } : {}), ...(useBack ? { mage: pick(backPool) } : {}) };
    return { number: campaign.battleNumber + 1, step, stageStep: campaign.stageStep, type: "normal",
      title: "途中战斗", location: "探索遭遇地点", description: "敌人出现在前方。", enemies, enemyAppearanceIds,
      enemyNames: Object.fromEntries(enemies.map((id) => [id, NORMAL_ENEMY_APPEARANCES[enemyAppearanceIds[id]].name])) };
  }
  const candidate = CAMPAIGN_BATTLES[Math.min(2, (step - 1) % 3)];
  const enemies = step <= 6
    ? [candidate.enemies[Math.floor(createSeededRandom(`stage1-single:${campaign.routeMap.seed}:${node.id}`)() * candidate.enemies.length)]]
    : ["guard", "mage"];
  const frontAppearanceId = enemies.includes("guard")
    ? (createSeededRandom(`normal-appearance:${campaign.routeMap.seed}:${node.id}`)() < 0.5 ? "giant" : "slime")
    : null;
  const enemyAppearanceIds = {
    ...(frontAppearanceId ? { guard: frontAppearanceId } : {}),
    ...(enemies.includes("mage") ? { mage: "mage" } : {}),
  };
  return {
    ...candidate,
    enemies,
    enemyAppearanceIds,
    enemyNames: Object.fromEntries(enemies.map((enemyId) => [enemyId,
      NORMAL_ENEMY_APPEARANCES[enemyAppearanceIds[enemyId]]?.name ?? candidate.enemyNames?.[enemyId],
    ])),
    number: campaign.battleNumber + 1,
    step,
    type,
    title: type === "elite" ? "精英遭遇" : "途中战斗",
    location: type === "elite" ? "精英遭遇地点" : "探索遭遇地点",
    // Route growth is applied once, when building the combat copy in prepareBattle.
    description: type === "elite" ? "强敌拦住了去路。" : "敌人出现在前方。",
  };
}

function enterBattle(campaign, node, type, forcedEncounterId = null) {
  const kind = type === "boss" ? "boss" : type === "elite" ? "elite" : "normal";
  node.resolution = kind;
  node.battle = kind === "boss"
    ? campaign.stageId === 4
      ? { number: campaign.completedBattles + 1, step: campaign.step, type: "boss", title: STAGE_FOUR_BOSS.name,
        location: "第四关终点", description: "击败暗之恶魔。", enemies: [STAGE_FOUR_BOSS.id],
        enemyNames: { [STAGE_FOUR_BOSS.id]: STAGE_FOUR_BOSS.name }, enemyGrowthExemptIds: [STAGE_FOUR_BOSS.id] }
      : campaign.stageId === 3
      ? { number: campaign.completedBattles + 1, step: campaign.step, type: "boss", title: "玛奇玛", location: "第三关终点", description: "击败玛奇玛。",
        enemies: [STAGE_THREE_BOSS_DATA.id], enemyNames: { [STAGE_THREE_BOSS_DATA.id]: STAGE_THREE_BOSS_DATA.name },
        enemyGrowthExemptIds: [STAGE_THREE_BOSS_DATA.id] }
      : campaign.stageId === 2
      ? { number: campaign.completedBattles + 1, step: campaign.step, type: "boss", title: "波罗斯", location: "龙级灾难降临", description: "击败波罗斯。",
        enemies: [STAGE_TWO_BOSS_DATA.id], enemyNames: { [STAGE_TWO_BOSS_DATA.id]: STAGE_TWO_BOSS_DATA.name },
        enemyGrowthExemptIds: [STAGE_TWO_BOSS_DATA.id] }
      : { ...CAMPAIGN_BATTLES.find((entry) => entry.type === "boss"), number: campaign.completedBattles + 1, step: campaign.step }
    : encounterFor(campaign, kind, node, forcedEncounterId);
  node.status = "in_progress";
  campaign.activeNode = node;
  campaign.currentBattle = node.battle;
  campaign.battleNumber = campaign.completedBattles + 1;
  campaign.consecutiveWithoutBattle = 0;
  campaign.status = "combat";
  campaign.combatLaunched = false;
  return { type: "battle", battle: campaign.currentBattle };
}

// Local fixture calls the same encounter builder and combat pipeline as route play.
export function startStageTwoDirectBattle(campaign, encounterId, localStep = campaign?.stageStep) {
  if (campaign?.stageId !== 2 || campaign.status !== "route" || !Number.isInteger(localStep) || localStep < 1 || localStep > 15) return false;
  const adventureEncounters = {
    gilgamesh: { eventId: "kings_treasury", choiceId: "treasury_advance" },
    suzuya: { eventId: "anteiku_2", choiceId: "anteiku_fight", series: "anteiku" },
    six_ear: { eventId: "giant_rock_2", choiceId: "rock_fight", series: "rock" },
  };
  const adventure = adventureEncounters[encounterId];
  const isBoss = encounterId === STAGE_TWO_BOSS_DATA.id;
  if (!adventure && !isBoss && !ELITE_ENEMY_DATA.some((entry) => entry.stageId === 2 && (entry.eliteEncounterId ?? entry.id) === encounterId)) return false;
  campaign.step += localStep - campaign.stageStep;
  campaign.stageStep = localStep;
  if (adventure) {
    // The local fixture enters the same event battle branch as route play.
    if (adventure.series) campaign.runCharacterState.eventSeries[adventure.series] = { chapter1Completed: true, chapter2Unlocked: true };
    campaign.activeNode = { id: `dev-direct:${encounterId}`, type: "question", status: "in_progress" };
    campaign.activeEventType = "adventure";
    campaign.status = "event";
    campaign.pendingEvent = createAdventureEventResult(campaign.runCharacterState, campaign.activeNode.id,
      adventure.eventId, campaign.random, campaign.partyIds.map((id) => campaign.partyStates[id]), campaign.stageId);
    if (!campaign.pendingEvent || !resolveCampaignEvent(campaign, adventure.choiceId)) return false;
    const started = startCampaignEventBattle(campaign);
    if (started) campaign.devBattleOnly = true;
    return started;
  }
  const node = { id: `dev-direct:${encounterId}`, type: isBoss ? "demon" : "elite", status: "pending" };
  const started = enterBattle(campaign, node, isBoss ? "boss" : "elite", isBoss ? null : encounterId);
  campaign.devBattleOnly = true;
  return started;
}

function completeActiveNode(campaign) {
  if (!campaign.activeNode || campaign.activeNode.status !== "in_progress") return false;
  campaign.activeNode.status = "completed";
  campaign.history.push({ id: campaign.activeNode.id, step: campaign.step, stageId: campaign.stageId, type: campaign.activeNode.type, resolution: campaign.activeNode.resolution, status: "completed" });
  campaign.activeNode = null;
  campaign.pendingEvent = null;
  campaign.activeEventType = null;
  campaign.routeMap.currentNodeId = campaign.history.at(-1).id;
  campaign.step += 1;
  campaign.stageStep += 1;
  generateRouteOptions(campaign);
  return true;
}

export function createCampaign(random = Math.random, options = {}) {
  const seed = options.seed ?? (random === Math.random ? Math.floor(Math.random() * 0x100000000) : 0);
  return {
    status: "intro", random, stageId: 1, step: 0, stageStep: 0, battleNumber: 0, completedBattles: 0,
    candidateIds: null, playerId: null, partyIds: [], partyStates: {}, playerHp: 0, playerMaxHp: 0, runCharacterState: null, nextAttackMultiplier: 1,
    consecutiveWithoutBattle: 0, routeMap: generateRouteMap(seed), routeOptions: [], history: [], eliteEncounterHistory: [], activeNode: null,
    currentBattle: null, pendingEvent: null, resolvedEvents: [], eventResolved: false, combatLaunched: false,
    startingSkillSelected: false, activeEventType: null, eventBattleSourceId: null,
    rewardBattleId: null, rewardPhase: null, rewardBattleType: null, stageTransition: null, stageTwoReward: null,
    essence: 0, essenceHistory: [], lastEssenceReward: null, adEssenceClaimed: false, activeShop: null, shopHistory: [], shopMedicines: [],
    chapter3Entered: false, chapter3FirstEncounterAssigned: false, stage2AdventureCount: 0, stage3AdventureCount: 0, trialOffered: false,
    hiddenBoss: { unlocked: false, storyShown: false, resolved: false, makimaCleared: false },
    trialAccepted: false, trialDeclined: false, trialCompleted: false, evolutionPending: false,
    trial: null, trialBattle: null, evolutionRewards: null,
  };
}

export function startCampaign(campaign) {
  if (!campaign || campaign.status !== "intro") return false;
  const pool = STARTING_CHARACTERS.filter((character) => !character.recruitOnly).map((character) => character.id);
  // Keep the opening draw reproducible without consuming event or combat rolls.
  const candidateRandom = createSeededRandom(`starter-candidates:${campaign.routeMap.seed}`);
  campaign.candidateIds = [];
  for (let i = 0; i < 2; i += 1) {
    const roll = Math.max(0, Math.min(0.999999999999, Number(candidateRandom()) || 0));
    campaign.candidateIds.push(pool.splice(Math.floor(roll * pool.length), 1)[0]);
  }
  campaign.status = "character-select";
  return true;
}

export function selectStartingCharacter(campaign, characterId, activeSkillId) {
  if (!campaign || campaign.status !== "character-select") return false;
  const character = campaign.candidateIds?.includes(characterId)
    ? STARTING_CHARACTERS.find((entry) => entry.id === characterId)
    : null;
  if (!character) return false;
  let runCharacterState;
  try { runCharacterState = createRunCharacterState(character, activeSkillId); }
  catch { return false; }
  campaign.playerId = character.id;
  campaign.partyIds = [character.id];
  campaign.runCharacterState = runCharacterState;
  campaign.partyStates = { [character.id]: runCharacterState };
  campaign.startingSkillSelected = activeSkillId !== null || (character.activeSkills ?? []).length === 0;
  campaign.playerHp = runCharacterState.currentHp;
  campaign.playerMaxHp = runCharacterState.maxHp;
  campaign.status = "entry";
  return { ...character };
}

export function chooseStartingSkill(campaign, skillId) {
  if (!campaign || campaign.status !== "entry" || campaign.startingSkillSelected || !campaign.runCharacterState) return false;
  const learned = learnActiveSkill(campaign.runCharacterState, skillId, `starting:${campaign.playerId}`);
  if (!learned) return false;
  campaign.startingSkillSelected = true;
  return learned;
}

export function beginJourney(campaign) {
  if (!campaign || campaign.status !== "entry" || !campaign.playerId || !campaign.startingSkillSelected) return false;
  campaign.step = 1;
  campaign.stageStep = 1;
  generateRouteOptions(campaign);
  return campaign.status;
}

export function getBattleDefinition(battleNumber) {
  return CAMPAIGN_BATTLES.find((battle) => battle.number === battleNumber) ?? null;
}

export function prepareBattle(campaign) {
  if (!campaign || campaign.status !== "combat" || campaign.combatLaunched) return null;
  const battle = campaign.currentBattle ?? CAMPAIGN_BATTLES.find((entry) => entry.type === "boss");
  if (!battle) return null;
  const playerTemplate = STARTING_CHARACTERS.find((character) => character.id === campaign.playerId);
  if (!playerTemplate) return null;
  const run = campaign.runCharacterState;
  if (!run || run.characterId !== playerTemplate.id) return null;
  if (campaign.trialBattle?.taskId === "will" && campaign.trial?.divinePunishmentBattlesLeft > 0 &&
      !run.divinePunishment) {
    for (const id of campaign.partyIds) {
      const state = campaign.partyStates[id];
      const reduction = Math.min(state.maxHp - 1, Math.floor(state.maxHp * TRIAL_RULES.divinePunishmentHpFraction));
      state.maxHp -= reduction;
      state.currentHp = Math.min(state.currentHp, state.maxHp);
      state.divinePunishment = { reduction, battlesLeft: campaign.trial.divinePunishmentBattlesLeft };
    }
    campaign.playerHp = run.currentHp;
    campaign.playerMaxHp = run.maxHp;
  }
  const agingBattle = battle.enemies.includes("aging-devil");
  const battleStartEffects = [];
  const routeStep = campaign.stageId >= 2 ? campaign.stageStep ?? battle.stageStep : battle.step;
  const routeGrowth = battle.hiddenGuy || battle.hiddenBoss || battle.hiddenArima || battle.ancientChallenge
    ? { hp: 1, atk: 1, def: 1 } : getRouteEnemyGrowth(battle.type, routeStep, campaign.stageId);
  const moneyBuff = battle.enemies?.includes("gilgamesh") &&
    campaign.runCharacterState.eventResults?.[campaign.eventBattleSourceId]?.data?.moneyBuff;
  const battleId = campaign.currentBattle?.hiddenBoss ? campaign.currentBattle.id : campaign.trialBattle?.id ?? (campaign.eventBattleSourceId
    ? `event:${campaign.eventBattleSourceId}` : campaign.activeNode?.id ?? `step-${campaign.step}-battle`);
  const allies = campaign.partyIds.map((id, index) => {
    const template = PLAYABLE_CHARACTERS.find((entry) => entry.id === id);
    const state = campaign.partyStates?.[id] ?? (id === campaign.playerId ? run : null);
    if (!template || !state) throw new RangeError(`Missing party member state: ${id}`);
    if (id === "gun-devil-ally" && state.passiveSkillId === "gun-devil-bullet-hole")
      state.passiveSkillId = "gun-devil-ally-bleed";
    let skillEffects = state.learnedActiveSkills.map((skillId) => getSkillAtLevel(state, skillId)).filter(Boolean);
    if (agingBattle) skillEffects = skillEffects.map((skill) => ({ ...SKILL_DATA[skill.id], ...SKILL_DATA[skill.id].levels[1], level: 1 }));
    const guarantee = state.nextBattleSkillGuarantee;
    if (guarantee) {
      const eligible = skillEffects.filter((skill) => guarantee.skillIds.includes(skill.id) && Number.isFinite(skill.chance));
      if (eligible.length) {
        const selected = eligible[Math.min(eligible.length - 1, Math.floor(Math.max(0, Math.min(0.999999999, campaign.random())) * eligible.length))];
        skillEffects = skillEffects.map((skill) => skill.id === selected.id ? { ...skill, chance: 1 } : skill);
        battleStartEffects.push({ type: "skill-guarantee", characterId: id, skillId: selected.id, skillName: selected.name, sourceId: guarantee.sourceId });
      }
      state.nextBattleSkillGuarantee = null;
    }
    const temporaryModifiers = getTemporaryCombatModifiers(state);
    const shopModifiers = (campaign.shopMedicines ?? []).filter((item) => item.recipientId === id && item.battlesLeft > 0)
      .reduce((sum, item) => ({ atk: Math.max(sum.atk, item.modifiers.atk ?? 0), def: Math.max(sum.def, item.modifiers.def ?? 0),
        allStatsMultiplier: Math.max(sum.allStatsMultiplier, item.modifiers.allStatsMultiplier ?? 1) }),
        { atk: 0, def: 0, allStatsMultiplier: 1 });
    const treasureModifiers = getTreasureCombatModifiers(state);
    const roundLimitedSpdEffects = getTemporaryEffects(state)
      .filter((effect) => effect.stat === "spd" && effect.roundsRemaining > 0)
      .map(({ amount, roundsRemaining }) => ({ amount, roundsRemaining }));
    const roundLimitedSpdTotal = roundLimitedSpdEffects.reduce((sum, effect) => sum + effect.amount, 0);
    const suppressedMaxHp = agingBattle && (state.passiveLevel ?? 1) > 1
      ? Math.max(1, state.maxHp - (SKILL_DATA[state.passiveSkillId]?.levels?.[2]?.maxHpBonus ?? 0)) : state.maxHp;
    const medicineHpBonus = Math.floor(suppressedMaxHp * (shopModifiers.allStatsMultiplier - 1));
    const suppressedActiveAttackBonus = agingBattle && id === "tang" && state.evolution?.phase === 2
      ? SKILL_DATA["journey-west"].levels[state.skillLevels["journey-west"] ?? 1]?.attackBonus ?? 0 : 0;
    const battlePanelAtk = Math.max(0, state.atk - suppressedActiveAttackBonus);
    const ally = {
      ...template, name: evolutionDisplayName(id, state.evolution) ?? template.name,
      ...(state.evolution?.phase === 2 ? evolvedBattlePresentation(id) : {}),
      rosterOrder: index,
      hp: suppressedMaxHp + medicineHpBonus, maxHp: suppressedMaxHp + medicineHpBonus, currentHp: battle.hiddenGuy || battle.hiddenBoss || battle.hiddenArima || battle.ancientChallenge
        ? suppressedMaxHp + medicineHpBonus : Math.max(id === "mahoraga-ally" ? Math.ceil((suppressedMaxHp + medicineHpBonus) * .5) : 0,
          Math.min(state.currentHp, suppressedMaxHp) + medicineHpBonus),
      ...(id === "tang" ? { tangGrowth: Object.fromEntries(["maxHp", "atk", "def", "spd"].map((stat) =>
        [stat, Math.max(0, (stat === "atk" ? battlePanelAtk : state[stat]) - template.baseStats[stat])])) } : {}),
      atk: Math.floor(battlePanelAtk * (id === campaign.playerId ? campaign.nextAttackMultiplier : 1) * temporaryModifiers.atkMultiplier * shopModifiers.allStatsMultiplier) + shopModifiers.atk,
      def: Math.max(0, Math.floor((state.def + temporaryModifiers.def) * shopModifiers.allStatsMultiplier) + shopModifiers.def), spd: Math.max(0, Math.floor((state.spd + temporaryModifiers.spd) * shopModifiers.allStatsMultiplier)),
      roundLimitedSpdEffects, spdWithoutRoundEffects: Math.max(0,
        Math.floor((state.spd + temporaryModifiers.spd - roundLimitedSpdTotal) * shopModifiers.allStatsMultiplier)),
      damageTakenMultiplier: temporaryModifiers.damageTakenMultiplier * (moneyBuff ? .8 : 1),
      damageDealtMultiplier: temporaryModifiers.damageDealtMultiplier * (moneyBuff ? 1.2 : 1),
      damageReductionBonus: treasureModifiers.damageReduction, dodgeRateBonus: treasureModifiers.dodgeRateBonus,
      skillDodgeRateBonus: treasureModifiers.skillDodgeRateBonus,
      quinqueGuard: state.permanentEffects?.some((effect) => effect.id === "quinque_guard") ?? false,
      whiteSpiritBlessing: state.permanentEffects?.some((effect) => effect.id === "white_spirit_blessing") ?? false,
      sukunaFingerCount: state.permanentEffects?.filter((effect) => effect.id === "sukuna_finger").length ?? 0,
      gunFragmentCount: state.permanentEffects?.filter((effect) => effect.id === "gun_devil_fragment").length ?? 0,
      oniHammer: state.permanentEffects?.some((effect) => effect.id === "oni_hammer") ?? false,
      sealedHead: state.permanentEffects?.some((effect) => effect.id === "sealed_head") ?? false,
      sealedCardPower: state.permanentEffects?.some((effect) => effect.id === "card_power") ?? false,
      quinqueCrit: state.permanentEffects?.some((effect) => effect.id === "quinque_crit") ?? false,
      shikonOverhealShield: state.permanentEffects?.some((effect) => effect.id === "shikon_fragment") ?? false,
      unavoidableAttack: treasureModifiers.unavoidableAttack,
      lifesteal: treasureModifiers.lifesteal, normalAttackCurrentHpRatio: treasureModifiers.normalAttackCurrentHpRatio,
      critChance: state.critRate, critMultiplier: state.critMultiplier,
      passiveSkillId: state.passiveSkillId, passiveLevel: agingBattle ? 1 : state.passiveLevel ?? 1,
      extraPassiveSkillIds: state.extraPassiveSkillIds ?? [], evolutionPhase: state.evolution?.phase ?? 1,
      coordinateMaxHpApplied: Boolean(state.coordinateMaxHpApplied),
      row: state.extraPassiveSkillIds?.includes("mirror-flower") ? (template.row === "front" ? "back" : "front") : template.row,
      position: state.extraPassiveSkillIds?.includes("mirror-flower") ? (template.position === "front" ? "back" : "front") : template.position,
      bookStatAppliedIds: state.bookStatAppliedIds ?? [],
      apocalypseKnightLevel: state.skillLevels?.["apocalypse-knight"] ?? 1,
      skills: skillEffects, skill: skillEffects[0] ?? null,
    };
    if (id === "tang" && state.evolution?.phase === 2) {
      const journey = skillEffects.find((skill) => skill.id === "journey-west");
      ally.tangSummonHpBonus = journey?.summonHpBonus ?? 0;
      ally.tangWukongReconciled = Boolean(journey?.reconcileWukong);
    }
    if (battle.enemies.includes("odin")) {
      const stat = odinWeakestPointStat(state.statPointChoices);
      ally.odinMimirStat = stat;
      if (stat) {
        if (stat === "maxHp") ally.odinMimirHpBefore = ally.currentHp;
        ally[stat] = Math.max(stat === "maxHp" ? 1 : 0, Math.floor(ally[stat] * .7));
        if (stat === "maxHp") {
          ally.hp = ally.maxHp;
          ally.currentHp = Math.min(ally.currentHp, ally.maxHp);
          ally.odinMimirBattleStartHp = ally.currentHp;
        }
      }
    }
    if (campaign.trialBattle?.taskId === "strength") ally.atk = Math.max(0, Math.floor(ally.atk * .8));
    if (campaign.trialBattle?.taskId === "wisdom") ally.def = Math.max(0, Math.floor(ally.def * .8));
    ally.stoneMaskHealingBlocked = hasStoneMask(state);
    return ally;
  });
  campaign.nextAttackMultiplier = 1;
  if (battle.slotMachine) {
    // Hakari copies only the hero and first partner, then takes 70% of that panel.
    const wagerMembers = allies.slice(0, 2);
    battle.enemyBaseStats.hakari = {
      hp: campaign.localTestStoryFlow ? 1 : Math.max(1, Math.floor(wagerMembers.reduce((sum, unit) => sum + unit.maxHp, 0) * .7)),
      atk: Math.floor(wagerMembers.reduce((sum, unit) => sum + unit.atk, 0) * .7),
      def: Math.floor(wagerMembers.reduce((sum, unit) => sum + unit.def, 0) * .7),
      spd: Math.floor(wagerMembers.reduce((sum, unit) => sum + unit.spd, 0) * .7),
    };
  }
  const enemies = battle.enemies.map((enemyId) => {
    const template = ANCIENT_UNITS[enemyId] ?? enemyTemplates.get(enemyId) ?? ELITE_ENEMY_DATA.find((entry) => entry.id === enemyId) ??
      (enemyId === GUN_DEVIL.id ? GUN_DEVIL : null) ??
      (enemyId === STAGE_TWO_BOSS_DATA.id ? STAGE_TWO_BOSS_DATA : null) ??
      (enemyId === STAGE_THREE_BOSS_DATA.id ? STAGE_THREE_BOSS_DATA : null) ??
      (enemyId === STAGE_FOUR_BOSS.id ? STAGE_FOUR_BOSS : null) ?? EVENT_ENEMY_DATA[enemyId] ?? TRIAL_ENEMY_DATA[enemyId];
    if (!template) throw new RangeError(`Unknown battle enemy: ${enemyId}`);
    const appearanceId = battle.type === "normal"
      ? battle.enemyAppearanceIds?.[enemyId] ?? (enemyId === "guard" ? "giant" : enemyId === "mage" ? "mage" : null)
      : null;
    const appearance = appearanceId ? NORMAL_ENEMY_APPEARANCES[appearanceId] : null;
    const stageTwoNormal = campaign.stageId === 2 && battle.type === "normal";
    const stageThreeNormal = campaign.stageId === 3 && battle.type === "normal";
    const trialNormal = campaign.trialBattle?.encounterKind === "ordinary";
    const dinaStageMultiplier = 1 + DINA_STAGE_GROWTH * (campaign.stageId - 1);
    const baseStats = enemyId === "dina" ? Object.fromEntries(["hp", "atk", "def", "spd"].map((stat) =>
      [stat, Math.max(1, Math.floor(template[stat] * dinaStageMultiplier))]))
      : trialNormal ? getStageThreeNormalEnemyStats(template.row === "front" ? "guard" : "mage", routeStep)
      : stageTwoNormal ? getStageTwoNormalEnemyStats(enemyId, routeStep)
      : stageThreeNormal ? getStageThreeNormalEnemyStats(enemyId, routeStep)
      : battle.enemyBaseStats?.[enemyId] ?? (campaign.stageId === 1 && battle.type === "normal"
        ? { ...template, atk: template.atk + 10 } : template);
    const hiddenScale = battle.hiddenGuy || battle.hiddenArima
      ? { 2: 1, 3: 1.2, 4: 1.5 }[campaign.stageId] ?? 1
      : battle.hiddenBoss && enemyId === GUN_DEVIL.id
        ? { 2: 1, 3: 1, 4: 1.2 }[campaign.stageId] ?? 1 : 1;
    const fingerCount = enemyId === "sukuna" ? treasureCount(campaign, "sukuna_finger") : 0;
    const baseHp = reduceForTreasures(baseStats.hp ?? baseStats.maxHp, fingerCount, 3, 1);
    const enemyGrowth = stageTwoNormal || stageThreeNormal || battle.type === "elite" ||
      battle.enemyGrowthExemptIds?.includes(enemyId) ? { hp: 1, atk: 1, def: 1 } : routeGrowth;
    const normalScale = campaign.stageId <= 2 && battle.type === "normal" ? EARLY_NORMAL_ENEMY_STAT_SCALE : 1;
    const trialScale = trialNormal ? .8 : 1;
    const curse = campaign.runCharacterState.eventSeries?.deathNote?.curse;
    const curseMultiplier = curse?.stageId === campaign.stageId
      ? battle.type === "elite" ? curse.eliteHpMultiplier : battle.type === "boss" ? curse.bossHpMultiplier : 1 : 1;
    const maxHp = Math.max(1, Math.floor(Math.floor(baseHp * enemyGrowth.hp) * normalScale * trialScale * curseMultiplier * hiddenScale));
    const summonedGuard = template.summonPassive?.unitId === "guard" ? (() => {
      const guard = enemyTemplates.get("guard");
      const stageStats = campaign.stageId === 1 ? guard
        : campaign.stageId === 2 ? getStageTwoNormalEnemyStats("guard", routeStep)
        : campaign.stageId === 3 ? getStageThreeNormalEnemyStats("guard", routeStep)
        : campaign.stageId === 4 ? STAGE_FOUR_ENEMY_STATS["armored-titan"] : null;
      if (!stageStats) throw new RangeError(`No ordinary front-line stats for stage ${campaign.stageId}`);
      const growth = campaign.stageId === 1 ? getRouteEnemyGrowth("normal", routeStep, campaign.stageId)
        : { hp: 1, atk: 1, def: 1 };
      const normalScale = campaign.stageId === 2 ? EARLY_NORMAL_ENEMY_STAT_SCALE : 1;
      const hp = Math.max(1, Math.floor(stageStats.hp * growth.hp * normalScale));
      return { ...guard, name: "普通巨人", asset: NORMAL_ENEMY_APPEARANCES.giant.asset,
        appearanceId: "giant", visualId: "giant", hp, maxHp: hp, currentHp: hp,
        atk: Math.max(1, Math.floor(stageStats.atk * growth.atk * normalScale)),
        def: Math.max(1, Math.floor(stageStats.def * growth.def * normalScale)),
        spd: Math.max(1, Math.floor(stageStats.spd * normalScale)),
        skill: null, skills: [], rosterOrder: 1 };
    })() : null;
    const isDeidaraBoss = battle.type === "boss" && battle.enemyNames?.[enemyId] === "迪达拉";
    const bossSkillConfig = SKILL_DATA["c4-garuda"];
    const bossSkill = isDeidaraBoss ? { ...bossSkillConfig, ...bossSkillConfig.levels[1], level: 1 } : null;
    const eliteSkills = (template.activeSkills ?? []).map((skillId) => {
      const config = SKILL_DATA[skillId];
      return config?.levels?.[1] ? { ...config, ...config.levels[1], level: 1,
        ...(campaign.stageId === 4 && skillId === "reiner-sat-down" ? { reduction: .4 } : {}) } : null;
    }).filter(Boolean);
    const mimic = enemyId === "six_ear" ? allies.find((ally) => ally.id === campaign.playerId) : null;
    const stageFour = campaign.stageId === 4;
    return {
      ...template, name: battle.enemyNames?.[enemyId] ?? appearance?.name ?? template.name,
      ...(stageFour ? {
        row: template.row,
        position: template.position,
        stageFourVariant: true,
        ...(enemyId === "armored-titan" ? { stageFourArmorReduction: .4 } : {}),
        ...(enemyId === "colossal-titan" ? { periodicPassive: { ...template.periodicPassive, allyDamage: 500 } } : {}),
        ...(["shin", "noi"].includes(enemyId) ? { stageFourReviveRatio: .7 } : {}),
        ...(enemyId === "toji" ? { tojiFatigueAtHit: 8 } : {}),
      } : {}),
      ...(campaign.localTestStoryFlow && battle.hiddenBoss && enemyId === GUN_DEVIL.id
        ? { localTestYoruHp: 1 } : {}),
      nightGuyEligible: Boolean(battle.hiddenGuy && enemyId === "might-guy"),
      hiddenBossScale: hiddenScale,
      ...(enemyId === GUN_DEVIL.id ? { challengeFragmentCount: fragmentCount(campaign) } : {}),
      ...(enemyId === "ymir" ? { challengeFluidCount: treasureCount(campaign, "giant_spinal_fluid") } : {}),
      ...(mimic ? {
        mimicSourceId: mimic.id, animationTiming: mimic.animationTiming,
        asset: mimic.asset, animations: { ...mimic.animations, death: template.deathAnimation }, visualId: mimic.visualId ?? mimic.id,
        attackType: mimic.attackType, skillAnimationMap: mimic.skillAnimationMap,
        hp: mimic.maxHp, maxHp: mimic.maxHp, currentHp: mimic.currentHp,
        atk: mimic.atk, def: mimic.def, spd: mimic.spd,
        critChance: mimic.critChance, critMultiplier: mimic.critMultiplier,
        dodgeRateBonus: mimic.dodgeRateBonus, damageReductionBonus: mimic.damageReductionBonus,
        lifesteal: mimic.lifesteal, normalAttackCurrentHpRatio: mimic.normalAttackCurrentHpRatio,
        unavoidableAttack: mimic.unavoidableAttack, damageTakenMultiplier: mimic.damageTakenMultiplier,
        damageDealtMultiplier: mimic.damageDealtMultiplier,
        roundLimitedSpdEffects: mimic.roundLimitedSpdEffects?.map((effect) => ({ ...effect })),
        spdWithoutRoundEffects: mimic.spdWithoutRoundEffects,
        passiveSkillId: mimic.passiveSkillId, passiveLevel: mimic.passiveLevel,
        extraPassiveSkillIds: [...(mimic.extraPassiveSkillIds ?? [])],
        skills: mimic.skills.map((skill) => ({ ...skill })), skill: mimic.skill ? { ...mimic.skill } : null,
      } : {}),
      ...(appearance ? { asset: appearance.asset, appearanceId, visualId: appearanceId } : {}),
      ...((stageTwoNormal || stageThreeNormal) && appearanceId ? { normalPassiveId: appearanceId } : {}),
      ...(isDeidaraBoss ? {
        role: "爆破艺术家",
        visualId: "deidara",
        asset: "assets/deidara-v2/idle/idle_1.png",
        animations: DEIDARA_ANIMATIONS,
        attackAnimation: "attack",
        skillAnimationMap: { "c4-garuda": "skill1" },
      } : {}),
      hp: mimic?.maxHp ?? maxHp, maxHp: mimic?.maxHp ?? maxHp, currentHp: mimic?.currentHp ?? maxHp,
      atk: mimic?.atk ?? (baseStats.atk === 0 ? 0 : Math.max(1, Math.floor(Math.floor(reduceForTreasures(baseStats.atk, fingerCount, 3) * enemyGrowth.atk) * normalScale * trialScale * hiddenScale))),
      def: mimic?.def ?? Math.max(1, Math.floor(Math.floor(baseStats.def * enemyGrowth.def) * normalScale * trialScale * hiddenScale)),
      spd: mimic?.spd ?? Math.max(1, Math.floor(baseStats.spd * normalScale * trialScale * hiddenScale)),
      ...(summonedGuard ? { summonPassive: { ...template.summonPassive, unit: summonedGuard } } : {}),
      ...(template.type === "elite" || template.activeSkills?.length ? {
        team: "enemy", row: template.row ?? "front",
        position: template.position ?? "front",
        skills: eliteSkills, skill: eliteSkills[0] ?? null,
        skillAnimationMap: template.skillAnimationMap ?? {},
      } : {}),
      ...(template.elitePassiveId ? { elitePassiveId: template.elitePassiveId } : {}),
      ...(template.escapeAsset ? { escapeAsset: template.escapeAsset } : {}),
      ...(isDeidaraBoss ? { skill: bossSkill, skills: [bossSkill], c0DamagePerRound: battle.enemyMechanics?.[enemyId]?.c0DamagePerRound ?? 70 } : {}),
    };
  });
  const combatRunStates = { ...campaign.partyStates };
  if (enemies.some((enemy) => enemy.id === "six_ear")) {
    const snapshot = JSON.parse(JSON.stringify(run));
    snapshot.characterId = "six_ear";
    snapshot.passiveUses = {};
    snapshot.battleStartPassiveChecks = {};
    combatRunStates.six_ear = snapshot;
  }
  campaign.currentBattle.id = battleId;
  if (battle.enemies.includes("makima")) {
    for (const id of ["makima-bomb", "flamethrower-devil"]) {
      const template = STAGE_THREE_MINIONS[id];
      const skills = (template.activeSkills ?? []).map((skillId) => {
        const config = SKILL_DATA[skillId];
        return { ...config, ...config.levels[1], level: 1 };
      });
      const source = id === "makima-bomb" ? ELITE_ENEMY_DATA.find((entry) => entry.id === "bomb-demon") : null;
      enemies.push({ ...template, maxHp: template.hp, currentHp: template.hp,
        ...(source ? { animations: { ...source.animations, ...template.animations }, skillAnimationMap: source.skillAnimationMap } : {}),
        rosterOrder: enemies.length + 1, skills, skill: skills[0] ?? null });
    }
  }
  campaign.combatLaunched = true;
  return {
    battle: campaign.currentBattle, roster: [...allies, ...enemies],
    combatOptions: { runCharacterState: run, runCharacterStates: combatRunStates, playerId: campaign.playerId, battleId, battleStartEffects },
  };
}

export function getFateReward(campaign) { return campaign?.pendingFateReward ?? null; }

export function claimApocalypseReward(campaign, recipientId) {
  if (!campaign?.pendingApocalypseReward || campaign.status !== "settlement" ||
      campaign.settlementNext !== "hidden_boss_win" || !campaign.partyIds.includes(recipientId)) return false;
  const member = campaign.partyStates?.[recipientId];
  if (!member || member.extraPassiveSkillIds?.includes("apocalypse-knight")) return false;
  member.extraPassiveSkillIds ??= [];
  member.extraPassiveSkillIds.push("apocalypse-knight");
  member.skillLevels ??= {};
  member.skillLevels["apocalypse-knight"] = 1;
  member.skillHistory ??= [];
  member.skillHistory.push({ skillId: "apocalypse-knight", level: 1,
    sourceId: `hidden-boss:${campaign.currentBattle?.id ?? "yoru"}`, kind: "learn" });
  campaign.pendingApocalypseReward = false;
  campaign.hiddenBoss.apocalypseRewarded = true;
  return { skillId: "apocalypse-knight", recipientId, level: 1 };
}

export const recruitPartyMember = recruitPartyMemberInternal;

export function resolveSlotMachineChoice(campaign, choiceId) {
  const record = campaign?.runCharacterState?.eventResults?.[campaign.activeNode?.id];
  if (campaign?.status !== "event" || record?.eventId !== "slot_machine" ||
      campaign.eventResolved || !campaign.activeNode || record.status !== "pending") return false;
  campaign.pendingEvent = record;
  const data = record.data;
  if (data.phase === "entry") {
    if (choiceId === "slot_leave") {
      data.phase = "done";
      record.status = "completed";
      record.result = { skipped: true };
      campaign.eventResolved = true;
      return record.result;
    }
    // Pending design choice: a zero-essence all-in is disabled so it cannot
    // create free winnings or a repeatable free challenge.
    if (choiceId !== "slot_all_in" || campaign.essence <= 0) return false;
    data.bet = campaign.essence;
    campaign.essence = 0;
    data.phase = "dice";
    campaign.essenceHistory.push({ sourceId: record.sourceId, stageId: campaign.stageId,
      amount: -data.bet, reason: "slot_machine_stake" });
    return { phase: "dice", bet: data.bet };
  }
  if (data.phase === "dice" && choiceId === "slot_roll") {
    const die = () => 1 + Math.floor(Math.min(.999999999999, Math.max(0, Number(campaign.random()) || 0)) * 6);
    const houseRoll = Math.min(.999999999999, Math.max(0, Number(campaign.random()) || 0));
    const house = houseRoll < .25 ? 4 : houseRoll < .75 ? 5 : 6;
    const player = die();
    const outcome = player === house ? "tie" : player > house ? "win" : "loss";
    data.rolls.push({ player, house, outcome });
    if (outcome !== "tie") {
      data.phase = outcome;
      if (outcome === "win") {
        campaign.essence = data.bet * 2;
        applyRadarEssenceGrowth(campaign, data.bet);
        campaign.essenceHistory.push({ sourceId: record.sourceId, stageId: campaign.stageId,
          amount: data.bet, reason: "slot_machine_win" });
      }
    }
    return { phase: data.phase, player, house, outcome, bet: data.bet, essence: campaign.essence };
  }
  if (["win", "loss"].includes(data.phase)) {
    if ((data.phase === "win" && choiceId === "slot_collect" && data.bet < 100) ||
        (data.phase === "loss" && choiceId === "slot_accept")) {
      record.status = "completed";
      record.result = { phase: data.phase, bet: data.bet, rolls: [...data.rolls], essence: campaign.essence };
      data.phase = "done";
      campaign.eventResolved = true;
      return record.result;
    }
    if (choiceId !== "slot_fight") return false;
    campaign.challengeHpSnapshot = Object.fromEntries(campaign.partyIds.map((id) => [id, campaign.partyStates[id].currentHp]));
    const stats = Object.fromEntries(["maxHp", "atk", "def", "spd"].map((stat) => [stat,
      Math.floor(campaign.partyIds.slice(0, 2).reduce((sum, id) =>
        sum + Math.max(0, campaign.partyStates[id]?.[stat] ?? 0), 0) * .7)]));
    campaign.currentBattle = { id: `slot-machine:${record.sourceId}`, type: "event", slotMachine: true,
      number: ++campaign.battleNumber, step: campaign.step, stageStep: campaign.stageStep,
      title: "秤金次", location: "老虎机", enemies: ["hakari"], enemyNames: { hakari: "秤金次" },
      enemyBaseStats: { hakari: { hp: campaign.localTestStoryFlow ? 1 : Math.max(1, stats.maxHp),
        atk: stats.atk, def: stats.def, spd: stats.spd } },
      enemyGrowthExemptIds: ["hakari"] };
    data.phase = "battle";
    record.status = "in_battle";
    campaign.status = "combat";
    campaign.combatLaunched = false;
    return { phase: "battle", bet: data.bet };
  }
  return false;
}

function claimFateRewardImpl(campaign, recipientId, treasureId = null) {
  const offer = getFateReward(campaign);
  const member = campaign?.partyStates?.[recipientId];
  if (!offer || !member || !campaign.partyIds.includes(recipientId) ||
      (offer.type === "long" && offer.bookId === "heavenly_restriction_book" && recipientId === "tang")) return false;
  const sourceId = `${offer.sourceId}:fate-reward`;
  let result;
  if (offer.type === "long") {
    const book = SHOP_RULES.books.find((entry) => entry.id === offer.bookId);
    if (!book) return false;
    if (book.skillType === "passive-upgrade") result = upgradePassiveSkill(member, sourceId);
    else if (book.skillType === "passive" && !(member.extraPassiveSkillIds ?? []).includes(book.skillId)) {
      member.extraPassiveSkillIds ??= [];
      member.extraPassiveSkillIds.push(book.skillId);
      applyPassiveBookStats(member);
      result = { bookId: book.id, skillId: book.skillId };
    }
    if (result) member.skillHistory.push({ skillId: book.skillId ?? result.skillId, sourceId, kind: "fate-book" });
  } else {
    const selectedId = offer.type === "medium" ? treasureId : offer.treasureId;
    if (!offer.choices.includes(selectedId)) return false;
    result = grantEventTreasure(member, sourceId, selectedId, campaign.stageId, "命运石之门实验奖励");
    if (result) applyRadarEssenceGrowth(campaign, 0);
    if (result && ["vip_card", "premium_vip_card"].includes(selectedId)) activateVipCard(campaign, selectedId);
  }
  if (!result) return false;
  campaign.runCharacterState.fateExperiment.rewardClaimed = true;
  campaign.pendingFateReward = null;
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  return result;
}

function advanceFateExperiment(campaign) {
  const experiment = campaign.runCharacterState?.fateExperiment;
  if (!experiment || experiment.rewardClaimed || experiment.battlesRemaining <= 0) return;
  experiment.battlesRemaining -= 1;
  if (experiment.battlesRemaining > 0) return;
  const type = experiment.type;
  const offer = { sourceId: experiment.sourceId, type };
  if (type === "medium") offer.choices = ["giant_spinal_fluid", "gun_devil_fragment", "sukuna_finger"];
  else if (type === "short") {
    const pool = Object.values(TREASURE_DATA).filter((item) => item.grade === "common" && (item.price ?? 15) < 20);
    offer.treasureId = pool[Math.floor(campaign.random() * pool.length)].id;
    offer.choices = [offer.treasureId];
  } else {
    const books = SHOP_RULES.books.filter((book) => campaign.partyIds.some((id) => {
      const member = campaign.partyStates[id];
      return book.skillType === "passive-upgrade" ? (member.passiveLevel ?? 1) === 1 && SKILL_DATA[member.passiveSkillId]?.levels?.[2]
        : book.skillType === "passive" && !(member.extraPassiveSkillIds ?? []).includes(book.skillId)
          && !(book.skillId === "heavenly-restriction-book" && id === "tang");
    }));
    offer.bookId = books[Math.floor(campaign.random() * books.length)]?.id ?? null;
  }
  campaign.pendingFateReward = offer;
}

function applyAngelBreathBattleRecovery(campaign) {
  for (const id of campaign.partyIds) {
    const state = campaign.partyStates[id];
    if (!state || !state.permanentEffects?.some((effect) => effect.id === "angel_breath")) continue;
    const growth = TREASURE_DATA.angel_breath.battleEndMaxHpGain;
    state.maxHp += growth;
    state.permanentEffects.push({ id: "angel_breath_growth", name: "大天使的气息·战后成长",
      sourceId: `angel-breath:${campaign.currentBattle?.id}:${campaign.battleNumber}`,
      sourceLabel: "战斗结束", stageId: campaign.stageId, maxHp: growth });
    const before = state.currentHp;
    if (before > 0 && !hasStoneMask(state))
      state.currentHp = Math.min(state.maxHp, before + Math.floor(state.maxHp * TREASURE_DATA.angel_breath.battleEndHealRatio));
    campaign.lastBattleRecovery.push({ characterId: id, kind: "angel_breath", maxHpGain: growth,
      maxHp: state.maxHp, restored: state.currentHp - before, currentHp: state.currentHp });
  }
}

function reviveFallenPartyAfterVictory(campaign) {
  if (campaign.stageId < 2 || campaign.partyIds.length < 2) return;
  for (const id of campaign.partyIds) {
    const state = campaign.partyStates[id];
    if (state?.currentHp !== 0 || hasStoneMask(state)) continue;
    state.currentHp = Math.max(1, Math.floor(state.maxHp * .05));
    campaign.lastBattleRecovery.push({ characterId: id, kind: "revive",
      restored: state.currentHp, currentHp: state.currentHp });
  }
}

function restoreChallengeHpSnapshot(campaign) {
  for (const id of campaign.partyIds ?? []) {
    const member = campaign.partyStates?.[id];
    const before = campaign.challengeHpSnapshot?.[id];
    if (member && Number.isFinite(before)) member.currentHp = Math.max(0, Math.min(member.maxHp, before));
  }
  campaign.playerHp = campaign.runCharacterState?.currentHp ?? campaign.playerHp;
  campaign.playerMaxHp = campaign.runCharacterState?.maxHp ?? campaign.playerMaxHp;
  campaign.challengeHpSnapshot = null;
}

export function finishBattle(campaign, outcome, playerHp, battleEvents = [], finalCharacters = null) {
  if (!campaign || campaign.status !== "combat" || !campaign.combatLaunched) return false;
  campaign.combatLaunched = false;
  campaign.lastBattleRecovery = [];
  campaign.lastEssenceReward = null;
  campaign.lastRadarRewards = [];
  campaign.shopMedicines = (campaign.shopMedicines ?? []).filter((item) => --item.battlesLeft > 0);
  // Jason changes the run's HP ceiling, not just this battle copy. Apply the
  // immutable precomputed events once, before clamping each member's HP.
  for (const event of battleEvents) {
    if (event?.type !== "jason-max-hp" || !campaign.partyIds.includes(event.targetId)) continue;
    const state = campaign.partyStates?.[event.targetId] ??
      (event.targetId === campaign.playerId ? campaign.runCharacterState : null);
    if (state) state.maxHp = Math.max(1, state.maxHp - event.reduction);
  }
  for (const event of battleEvents) {
    if (event?.type !== "normal-passive-gollum") continue;
    const stolen = Math.min(Math.max(0, campaign.essence ?? 0), event.amount ?? 3);
    campaign.essence = Math.max(0, (campaign.essence ?? 0) - stolen);
    campaign.essenceHistory ??= [];
    campaign.essenceHistory.push({ battleId: campaign.currentBattle?.id, stageId: campaign.stageId,
      amount: -stolen, reason: "gollum" });
    event.stolen = stolen;
  }
  for (const event of battleEvents) {
    if (event?.type !== "ah-fu-escape" || !campaign.partyIds.includes(event.targetId) || event.amount <= 0) continue;
    const state = campaign.partyStates[event.targetId];
    const key = `ah-fu-stolen:${campaign.currentBattle?.id}:${event.targetId}`;
    if (!state || state.consumedActions.includes(key)) continue;
    state.def = Math.max(0, state.def - event.amount);
    state.permanentEffects.push({ id: "ah_fu_stolen_def", name: "娜美的窃取", sourceId: key,
      amount: event.amount, description: `娜美逃跑后，DEF 永久 -${event.amount}。` });
    state.consumedActions.push(key);
  }
  campaign.playerMaxHp = campaign.runCharacterState?.maxHp ?? campaign.playerMaxHp;
  campaign.playerHp = Math.max(0, Math.min(campaign.playerMaxHp, playerHp));
  for (const id of campaign.partyIds) {
    const state = campaign.partyStates?.[id] ?? (id === campaign.playerId ? campaign.runCharacterState : null);
    const finished = finalCharacters?.find((character) => character.id === id &&
      (character.originalTeam === "ally" || (!character.originalTeam && character.team === "ally")));
    if (state) {
      if (campaign.currentBattle?.hiddenBoss && finished?.spinalSwordConverted && !finished?.apocalypseSwordConverted) continue;
      const finalHp = finished?.currentHp ?? (id === campaign.playerId ? campaign.playerHp : state.currentHp);
      const restoredOdinHp = finalHp > 0 && Number.isFinite(finished?.odinMimirHpBefore) &&
        Number.isFinite(finished?.odinMimirBattleStartHp)
        ? finished.odinMimirHpBefore + finalHp - finished.odinMimirBattleStartHp : finalHp;
      state.currentHp = Math.max(0, Math.min(state.maxHp, hasStoneMask(state) ? Math.min(finalHp, restoredOdinHp) : restoredOdinHp));
    }
  }
  const mahoraga = campaign.partyStates?.["mahoraga-ally"];
  if (mahoraga && campaign.partyIds.includes("mahoraga-ally")) {
    mahoraga.maxHp += 150;
    mahoraga.permanentEffects.push({ id: "mahoraga_growth", name: "魔虚罗·战斗成长", maxHp: 150,
      sourceId: campaign.currentBattle?.id, sourceLabel: "战斗结束", stageId: campaign.stageId });
  }
  const completedRounds = battleEvents.findLast((event) => event?.type === "battle-end")?.round ?? 1;
  for (const id of campaign.partyIds) {
    const state = campaign.partyStates?.[id] ?? (id === campaign.playerId ? campaign.runCharacterState : null);
    if (state) advanceTemporaryEffectsAfterBattle(state, completedRounds);
  }
  advanceFateExperiment(campaign);
  if (outcome !== "victory" && (campaign.runCharacterState?.essenceBlockedBattles ?? 0) > 0)
    campaign.runCharacterState.essenceBlockedBattles -= 1;
  if (campaign.runCharacterState && Array.isArray(battleEvents)) {
    const casts = new Set(battleEvents.filter(event => ["rasengan", "naruto-giant-rasengan"].includes(event?.skillId) && event.targetDied).map(event => event.skillCastId || [campaign.currentBattle?.id, event.round, event.attackerId].join(":")));
    for (const castId of casts) { const key = "rasengan-kill:" + castId; if (!campaign.runCharacterState.consumedActions.includes(key)) { campaign.runCharacterState.spd += 5; campaign.runCharacterState.consumedActions.push(key); } }
  }
  if (campaign.trial && campaign.partyIds.some((id) => campaign.partyStates[id]?.divinePunishment?.battlesLeft > 0)) {
    advanceDivinePunishment(campaign);
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  }
  campaign.lastHakariBookEssence = 0;
  if (outcome === "victory" && !campaign.hakariBookEssenceBattleIds?.includes(campaign.currentBattle?.id)) {
    const winners = new Set(battleEvents.filter((event) => event?.type === "hakari-book-roll" && event.roll === 6)
      .map((event) => event.targetId));
    if (winners.size) {
      const amount = winners.size * 10;
      campaign.essence = (campaign.essence ?? 0) + amount;
      campaign.lastHakariBookEssence = amount;
      campaign.essenceHistory ??= [];
      campaign.essenceHistory.push({ battleId: campaign.currentBattle?.id, stageId: campaign.stageId,
        amount, reason: "hakari_book" });
      (campaign.hakariBookEssenceBattleIds ??= []).push(campaign.currentBattle?.id);
      applyRadarEssenceGrowth(campaign, amount);
    }
  }
  if (campaign.trialBattle) {
    const completedTrialBattle = campaign.currentBattle;
    if (outcome === "victory") applyVictoryTreasureGrowth(campaign);
    const result = settleTrialBattle(campaign, outcome);
    if (result && result.status !== "defeat") {
      if (result.status !== "trial_next_battle") applyTrialBattleRecovery(campaign, outcome);
      applyAngelBreathBattleRecovery(campaign);
    } else applyAngelBreathBattleRecovery(campaign);
    if (outcome === "victory" && result) awardBattleEssence(campaign, completedTrialBattle);
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    return result;
  }
  if (campaign.currentBattle?.slotMachine) {
    const record = campaign.runCharacterState.eventResults[campaign.activeNode?.id];
    if (outcome === "victory") {
      campaign.hakariBookUnlocked = true;
      applyAngelBreathBattleRecovery(campaign);
      applyVictoryTreasureGrowth(campaign);
      campaign.completedBattles += 1;
      // A winning roll already returned the stake as part of the doubled payout.
      // After a losing roll, beating Hakari returns that stake before the bonus.
      const stakeRefund = record?.data?.rolls?.at(-1)?.outcome === "loss" ? record.data.bet : 0;
      campaign.essence += stakeRefund + 100;
      if (stakeRefund) campaign.essenceHistory.push({ battleId: campaign.currentBattle.id,
        stageId: campaign.stageId, amount: stakeRefund, reason: "slot_machine_stake_refund" });
      applyRadarEssenceGrowth(campaign, 100);
      campaign.essenceHistory.push({ battleId: campaign.currentBattle.id, stageId: campaign.stageId,
        amount: 100, reason: "slot_machine_victory" });
      campaign.lastEssenceReward = { amount: stakeRefund + 100, stakeRefund,
        reason: "slot_machine_victory" };
    } else {
      for (const id of campaign.partyIds) {
        const member = campaign.partyStates[id];
        if (member && Number.isFinite(campaign.challengeHpSnapshot?.[id]))
          member.currentHp = Math.max(0, Math.min(member.maxHp, campaign.challengeHpSnapshot[id]));
      }
      campaign.essence = 0;
    }
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    campaign.challengeHpSnapshot = null;
    if (record) {
      record.status = outcome === "victory" ? "completed" : "failed";
      record.result = { phase: outcome, bet: record.data.bet, rolls: [...record.data.rolls], essence: campaign.essence };
    }
    campaign.eventResolved = true;
    completeActiveNode(campaign);
    campaign.currentBattle = null;
    campaign.status = "route";
    return { status: "route", next: outcome === "victory" ? "slot_machine_win" : "slot_machine_failed" };
  }
  const ancientId = campaign.currentBattle?.ancientChallenge;
  if (outcome !== "victory" && (campaign.currentBattle?.hiddenGuy || campaign.currentBattle?.hiddenBoss || campaign.currentBattle?.hiddenArima || ancientId)) {
    const challenge = campaign.currentBattle.hiddenGuy ? "迈特凯"
      : campaign.currentBattle.hiddenArima ? "有马贵将" : ANCIENT_CHALLENGES[ancientId]?.name ?? "战争恶魔";
    if (ancientId) campaign.ancientChallenges[ancientId].failed = true;
    if (campaign.currentBattle.hiddenGuy) campaign.guyChallenge.failed = true;
    if (campaign.currentBattle.hiddenBoss) campaign.hiddenBoss.failed = true;
    if (campaign.currentBattle.hiddenArima && campaign.eventBattleSourceId) {
      completeAdventureBattle(campaign.runCharacterState, campaign.eventBattleSourceId, "defeat", campaign.random);
      campaign.runCharacterState.eventSeries.anteiku.chapter3Failed = true;
      campaign.activeEventType = "campfire";
      campaign.pendingEvent = null;
      campaign.eventResolved = false;
    }
    for (const id of campaign.partyIds) {
      const member = campaign.partyStates[id];
      if (member && Number.isFinite(campaign.challengeHpSnapshot?.[id]))
        member.currentHp = Math.max(0, Math.min(member.maxHp, campaign.challengeHpSnapshot[id]));
    }
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    campaign.challengeHpSnapshot = null;
    campaign.lastChallengeFailure = challenge;
    campaign.currentBattle = null;
    campaign.eventBattleSourceId = null;
    campaign.status = campaign.activeNode?.type === "campfire" ? "event" : "route";
    if (campaign.status === "route" && !campaign.routeOptions?.length) generateRouteOptions(campaign);
    return { status: campaign.status, next: "challenge_failed", challenge };
  }
  if (outcome !== "victory" || !campaign.partyIds.some((id) => (campaign.partyStates?.[id]?.currentHp ?? 0) > 0)) {
    applyAngelBreathBattleRecovery(campaign);
    if (campaign.eventBattleSourceId) completeAdventureBattle(campaign.runCharacterState, campaign.eventBattleSourceId, "defeat", campaign.random);
    campaign.settlementNext = "defeat";
    campaign.status = "settlement";
    return { status: "settlement", next: "defeat" };
  }
  if (ancientId) {
    applyVictoryTreasureGrowth(campaign);
    applyAngelBreathBattleRecovery(campaign);
    restoreChallengeHpSnapshot(campaign);
    campaign.completedBattles += 1;
    awardBattleEssence(campaign);
    awardPiggyBankInterest(campaign, campaign.currentBattle);
    grantSealedLimb(campaign, ancientId);
    campaign.ancientChallenges[ancientId].resolved = true;
    if (ancientId === "ymir") campaign.pendingGiantHomeReward = true;
    campaign.settlementNext = "ancient_win";
    campaign.status = "settlement";
    return { status: "settlement", next: "ancient_win" };
  }
  if (campaign.currentBattle?.hiddenGuy) {
    applyVictoryTreasureGrowth(campaign); applyAngelBreathBattleRecovery(campaign);
    restoreChallengeHpSnapshot(campaign);
    campaign.completedBattles += 1; campaign.playerHp = campaign.runCharacterState.currentHp;
    awardBattleEssence(campaign);
    awardPiggyBankInterest(campaign, campaign.currentBattle);
    if (!campaign.guyChallenge.rewarded) campaign.pendingEightGatesReward = true;
    grantSealedLimb(campaign, "night_guy");
    campaign.settlementNext = "guy_win"; campaign.status = "settlement";
    return { status: "settlement", next: "guy_win" };
  }
  if (campaign.currentBattle?.hiddenBoss) {
    reviveFallenPartyAfterVictory(campaign);
    applyVictoryTreasureGrowth(campaign);
    applyAngelBreathBattleRecovery(campaign);
    restoreChallengeHpSnapshot(campaign);
    campaign.hiddenBoss ??= { unlocked: true, storyShown: true, resolved: false, makimaCleared: false };
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.completedBattles += 1;
    if (!campaign.hiddenBoss?.rewarded) {
      const blocked = (campaign.runCharacterState?.essenceBlockedBattles ?? 0) > 0;
      if (blocked) campaign.runCharacterState.essenceBlockedBattles -= 1;
      const amount = blocked ? 0 : HIDDEN_BOSS_RULES.rewardEssence;
      campaign.essence = (campaign.essence ?? 0) + amount;
      applyRadarEssenceGrowth(campaign, amount);
      campaign.lastEssenceReward = { amount, reason: blocked ? "death_note" : "hidden_boss" };
      campaign.essenceHistory ??= [];
      campaign.essenceHistory.push({ battleId: campaign.currentBattle.id, stageId: campaign.stageId,
        amount, reason: blocked ? "death_note" : "hidden_boss" });
      campaign.hiddenBoss.rewarded = true;
      awardPiggyBankInterest(campaign, campaign.currentBattle);
    }
    if (!campaign.hiddenBoss.apocalypseRewarded) campaign.pendingApocalypseReward = true;
    grantSealedLimb(campaign, "yoru");
    campaign.settlementNext = "hidden_boss_win";
    campaign.status = "settlement";
    return { status: "settlement", next: "hidden_boss_win" };
  }
  // Victory is already fixed by the precomputed battle outcome. Rejoin fallen
  // allies first, then apply treasure healing; neither can rescue a lost fight.
  reviveFallenPartyAfterVictory(campaign);
  applyAngelBreathBattleRecovery(campaign);
  campaign.playerHp = campaign.runCharacterState.currentHp;
  applyVictoryTreasureGrowth(campaign);
  if (campaign.currentBattle?.hiddenArima) {
    restoreChallengeHpSnapshot(campaign);
    grantSealedLimb(campaign, "arima");
  }
  campaign.completedBattles += 1;
  campaign.consecutiveWithoutBattle = 0;
  const makimaRewardPending = campaign.currentBattle?.enemies?.includes("makima") && !campaign.devBattleOnly && !campaign.makimaRewardClaimed;
  if (!makimaRewardPending) awardBattleEssence(campaign);
  if (makimaRewardPending) {
    campaign.pendingMakimaReward ??= { phase: "skill", treasureClaims: [], statIndex: 0, treasureChoices: null };
    campaign.settlementNext = "victory";
    campaign.status = "settlement";
    return { status: "settlement", next: "victory" };
  }
  if (campaign.devBattleOnly) {
    campaign.settlementNext = "victory";
    campaign.status = "settlement";
    return { status: "settlement", next: "victory" };
  }
  if (campaign.currentBattle?.type === "boss" || campaign.activeNode?.type === "demon") {
    campaign.settlementNext = "victory";
    campaign.status = "settlement";
    return { status: "settlement", next: "victory" };
  }

  campaign.rewardBattleType = campaign.eventBattleSourceId
    ? campaign.runCharacterState.eventResults[campaign.eventBattleSourceId]?.data.battleType
    : campaign.currentBattle?.type === "elite" || campaign.activeNode?.resolution === "elite" ? "elite" : "normal";
  if (campaign.eventBattleSourceId) {
    const result = completeAdventureBattle(campaign.runCharacterState, campaign.eventBattleSourceId, "victory", campaign.random,
      { deferSpinalFluid: campaign.stageId >= 2 });
    if (!result || result.status !== "awaiting_reward") return false;
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.rewardBattleId = campaign.runCharacterState.eventResults[campaign.eventBattleSourceId].data.rewardBattleId;
  } else {
    campaign.rewardBattleId = campaign.activeNode?.id ?? campaign.currentBattle?.id;
    if (campaign.stageId === 1) createBattleRewardOffer(campaign.runCharacterState, campaign.rewardBattleId, campaign.rewardBattleType, campaign.random);
  }
  const giantRecord = campaign.eventBattleSourceId && campaign.runCharacterState.eventResults[campaign.eventBattleSourceId];
  campaign.rewardPhase = campaign.stageId >= 2 && giantRecord?.eventId === "giant_encirclement" &&
    giantRecord.data.choiceId === "giant_heart" ? "giant_recipient"
    : giantRecord?.eventId === "kings_treasury" ? "treasure"
      : giantRecord?.data.quinquePending ? "quinque"
      : giantRecord?.data.specialRewardId ? giantRecord.eventId === "anteiku_2" ? "event_epilogue" : "special_recipient" : "stat";
  campaign.status = "reward";
  if (campaign.activeNode) campaign.activeNode.rewardStatus = "pending";
  if (campaign.stageId >= 2) {
    const random = createSeededRandom(`stage2-reward:${campaign.routeMap.seed}:${campaign.rewardBattleId}`);
    const pool = STAGE_TWO_STAT_UPGRADES.map((upgrade) => upgrade.id);
    const choices = [];
    while (choices.length < 3) choices.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    const recipientIds = campaign.partyIds.length >= 4 || campaign.stageId === 4
      ? [...campaign.partyIds] : campaign.partyIds.slice(0, 2);
    campaign.stageTwoReward = { battleId: campaign.rewardBattleId, choices, recipientIds,
      assignments: [], phase: "stat" };
  }
  return { status: "reward", next: "reward", battleType: campaign.rewardBattleType };
}

function awardBattleEssence(campaign, battle = campaign.currentBattle) {
  const blocked = (campaign.runCharacterState?.essenceBlockedBattles ?? 0) > 0;
  const base = battle?.enemies?.includes("makima") ? { amount: 10, reason: "makima" } : essenceRewardForBattle(battle);
  const reward = blocked ? { amount: 0, reason: "death_note", blockedBaseAmount: base.amount } : base;
  if (blocked) campaign.runCharacterState.essenceBlockedBattles -= 1;
  campaign.essence = (campaign.essence ?? 0) + reward.amount;
  applyRadarEssenceGrowth(campaign, reward.amount);
  campaign.lastEssenceReward = reward;
  campaign.essenceHistory ??= [];
  campaign.essenceHistory.push({ battleId: battle?.id, stageId: campaign.stageId, ...reward });
  awardPiggyBankInterest(campaign, battle);
  return reward;
}

export function awardPiggyBankInterest(campaign, battle) {
  if (!campaign || !battle?.id || !(["elite", "boss", "demon"].includes(battle.type) || battle.hiddenGuy || battle.hiddenArima) ||
      !(campaign.partyIds ?? []).some((id) => campaign.partyStates?.[id]?.permanentEffects?.some((effect) => effect.id === "piggy_bank")) ||
      campaign.piggyBankInterestBattleIds?.includes(battle.id)) return 0;
  (campaign.piggyBankInterestBattleIds ??= []).push(battle.id);
  const amount = Math.min(10, Math.floor(Math.max(0, campaign.essence ?? 0) / 10));
  if (amount) {
    campaign.essence += amount;
    campaign.essenceHistory ??= [];
    campaign.essenceHistory.push({ battleId: battle.id, stageId: campaign.stageId, amount, reason: "piggy_bank" });
    applyRadarEssenceGrowth(campaign, amount);
  }
  return amount;
}

export function completeSettlement(campaign) {
  if (!campaign || campaign.status !== "settlement" || !campaign.settlementNext) return null;
  if (campaign.pendingApocalypseReward || campaign.pendingEightGatesReward || campaign.pendingMakimaReward || campaign.pendingGiantHomeReward) return null;
  const next = campaign.settlementNext;
  campaign.settlementNext = null;
  if (next === "victory" && campaign.activeNode) {
    campaign.activeNode.status = "completed";
    campaign.history.push({ id: campaign.activeNode.id, step: campaign.step, stageId: campaign.stageId, type: campaign.activeNode.type, resolution: campaign.activeNode.resolution, status: "completed" });
    campaign.activeNode = null;
  }
  if (next === "ancient_win") {
    const battle = campaign.currentBattle;
    campaign.currentBattle = null;
    const resumeStatus = campaign.activeNode?.type === "campfire" ? "event" : "route";
    if (battle?.ancientChallenge === "sukuna" && !campaign.partyIds.includes("mahoraga-ally")) {
      if (campaign.partyIds.length >= partyCapacity(campaign)) {
        campaign.pendingRecruitment = { characterId: "mahoraga-ally", sourceId: battle.id, resumeStatus };
        campaign.status = "party_replacement";
        return campaign.status;
      }
      recruitPartyMember(campaign, "mahoraga-ally", battle.id);
    }
    campaign.status = resumeStatus;
    if (resumeStatus === "route") generateRouteOptions(campaign);
    return campaign.status;
  }
  if (next === "guy_win") {
    campaign.guyChallenge.resolved = true; campaign.currentBattle = null;
    campaign.status = campaign.activeNode?.type === "campfire" ? "event" : "route";
    if (campaign.status === "route") generateRouteOptions(campaign);
    return campaign.status;
  }
  if (next === "hidden_boss_win") {
    campaign.hiddenBoss.resolved = true;
    const sourceId = campaign.currentBattle?.id ?? "hidden-boss";
    if (campaign.partyIds.includes("gun-devil-ally")) {
      campaign.currentBattle = null;
      campaign.status = campaign.devBattleOnly ? "victory" : campaign.activeNode?.type === "campfire" ? "event" : "route";
      if (campaign.status === "route") generateRouteOptions(campaign);
      return campaign.status;
    }
    if (campaign.partyIds.length >= partyCapacity(campaign)) {
      campaign.pendingRecruitment = { characterId: "gun-devil-ally", sourceId,
        resumeStatus: campaign.devBattleOnly ? "victory" : campaign.activeNode?.type === "campfire" ? "event" : "route" };
      campaign.currentBattle = null;
      campaign.status = "party_replacement";
      return campaign.status;
    }
    recruitPartyMember(campaign, "gun-devil-ally", sourceId);
    campaign.currentBattle = null;
    campaign.status = campaign.devBattleOnly ? "victory" : campaign.activeNode?.type === "campfire" ? "event" : "route";
    if (campaign.status === "route") generateRouteOptions(campaign);
    return campaign.status;
  }
  if (next === "victory" && campaign.stageId === 3 && campaign.currentBattle?.enemies?.includes("makima") &&
      !campaign.devBattleOnly) {
    campaign.hiddenBoss ??= { unlocked: false, storyShown: false, resolved: false, makimaCleared: false };
    campaign.hiddenBoss.makimaCleared = true;
    campaign.stageTransition = { phase: "stage3_interlude", lineIndex: 0 };
    campaign.status = "stage_transition";
    return campaign.status;
  }
  if (next === "victory" && campaign.stageId === 2 && campaign.currentBattle?.type === "boss" && !campaign.devBattleOnly) {
    campaign.step += 1;
    campaign.stageTransition = { phase: "stage2_skill", memberIndex: 0, statIndex: 0 };
    campaign.status = "stage_transition";
  } else if (next === "victory" && campaign.stageId === 1) {
    campaign.step += 1;
    campaign.stageTransition = { phase: "hero_skill", skillRemaining: 1, heroActiveSkillRemaining: 1, statRemaining: 3,
      candidateIds: [], partnerId: null, partnerStatRemaining: 5, partnerSkillRemaining: 1, offer: null };
    campaign.status = "stage_transition";
  } else campaign.status = next;
  return campaign.status;
}

export function finishPartyReplacement(campaign, replaceId) {
  if (campaign?.status !== "party_replacement" || !campaign.pendingRecruitment) return false;
  const { characterId, sourceId, resumeStatus } = campaign.pendingRecruitment;
  if (replaceId !== "__keep_party__" && !recruitPartyMember(campaign, characterId, sourceId, replaceId)) return false;
  campaign.pendingRecruitment = null;
  campaign.status = resumeStatus ?? (campaign.devBattleOnly ? "victory" : campaign.activeNode?.type === "campfire" ? "event" : "route");
  if (campaign.status === "route") generateRouteOptions(campaign);
  return campaign.status;
}

export function queueHiddenBossIntro(campaign) {
  if (!campaign?.playerId || !["route", "shop"].includes(campaign.status) || campaign.devBattleOnly) return false;
  campaign.hiddenBoss ??= { unlocked: false, storyShown: false, resolved: false, makimaCleared: false };
  if (campaign.hiddenBoss.storyShown || campaign.hiddenBoss.resolved ||
      fragmentCount(campaign) < HIDDEN_BOSS_RULES.fragmentGoal) return false;
  campaign.hiddenBoss.unlocked = true;
  campaign.hiddenBoss.storyShown = true;
  campaign.hiddenBoss.introReturnStatus = campaign.status;
  campaign.hiddenBoss.introPending = true;
  campaign.status = "hidden_boss_intro";
  return true;
}

export function deferHiddenBossChallenge(campaign) {
  if (campaign?.status !== "hidden_boss_intro" || !campaign.hiddenBoss?.introPending ||
      !campaign.hiddenBoss.unlocked || campaign.hiddenBoss.attempted) return false;
  campaign.hiddenBoss.deferred = true;
  campaign.hiddenBoss.introPending = false;
  campaign.status = campaign.hiddenBoss.introReturnStatus ?? "route";
  return true;
}

export function resumeHiddenBossAtCampfire(campaign) {
  if (campaign?.status !== "event" ||
      campaign.activeEventType !== "campfire" || !campaign.hiddenBoss?.unlocked ||
      campaign.hiddenBoss.resolved || campaign.eventResolved || campaign.activeNode?.hiddenChallengeUsed) return false;
  if (!campaign.activeNode) return false;
  campaign.activeNode.hiddenChallengeUsed = true;
  campaign.hiddenBoss.deferred = false;
  campaign.hiddenBoss.introPending = false;
  campaign.status = "hidden_boss_intro";
  return true;
}

export function beginHiddenBossChallenge(campaign) {
  if (campaign?.status !== "hidden_boss_intro" || !campaign.hiddenBoss?.unlocked ||
      campaign.hiddenBoss.introPending || campaign.hiddenBoss.resolved || campaign.hiddenBoss.attempted) return false;
  campaign.challengeHpSnapshot = Object.fromEntries(campaign.partyIds.map((id) => [id, campaign.partyStates[id].currentHp]));
  campaign.hiddenBoss.attempted = true;
  campaign.hiddenBoss.deferred = false;
  campaign.currentBattle = { id: `hidden-boss:${campaign.routeMap.seed}`, type: "boss", hiddenBoss: true,
    number: ++campaign.battleNumber, step: campaign.step, stageStep: campaign.stageStep,
    title: "枪之恶魔 → 战争恶魔·夜", location: "枪魔领域", enemies: [GUN_DEVIL.id] };
  campaign.combatLaunched = false;
  campaign.status = "combat";
  return true;
}

function finishRewardAndAdvance(campaign) {
  campaign.playerHp = campaign.runCharacterState.currentHp;
  if (campaign.eventBattleSourceId) {
    const record = campaign.runCharacterState.eventResults[campaign.eventBattleSourceId];
    if (record?.eventId === "kings_treasury" && !record.data.treasureOffer?.claimed) return false;
    if (record?.data.quinquePending && !record.data.quinqueClaimed) return false;
    if (record?.data.specialRewardId && !record.data.specialRewardClaimed) return false;
    if (campaign.stageId >= 2 && record?.status === "awaiting_reward") {
      record.status = "completed";
      record.result = { stageTwoAssignments: [...(campaign.stageTwoReward?.assignments ?? [])] };
    }
    if (record?.status !== "completed") return false;
    campaign.eventResolved = true;
  }
  if (campaign.activeNode) campaign.activeNode.rewardStatus = "claimed";
  if (campaign.currentBattle?.hiddenArima && campaign.activeNode?.type === "campfire") {
    campaign.currentBattle = null;
    campaign.rewardBattleId = null;
    campaign.rewardPhase = null;
    campaign.rewardBattleType = null;
    campaign.eventBattleSourceId = null;
    campaign.pendingEvent = null;
    campaign.activeEventType = "campfire";
    campaign.eventResolved = false;
    campaign.status = "event";
    return campaign.status;
  }
  const completed = completeActiveNode(campaign);
  if (!completed) return false;
  campaign.currentBattle = null;
  campaign.rewardBattleId = null;
  campaign.rewardPhase = null;
  campaign.rewardBattleType = null;
  campaign.eventBattleSourceId = null;
  return campaign.status;
}

export function getCampaignRewardOffer(campaign) {
  if (!campaign?.runCharacterState || campaign.status !== "reward" || !campaign.rewardBattleId) return null;
  if (campaign.stageId >= 2 && campaign.stageTwoReward) return campaign.stageTwoReward;
  return campaign.runCharacterState.rewardOffers[campaign.rewardBattleId] ?? null;
}

export function eliteDropId(campaign) {
  if (campaign?.currentBattle?.type !== "elite") return null;
  if (campaign.stageId === 4 && campaign.currentBattle.stageFourUnitIds?.length) {
    const unitId = campaign.currentBattle.stageFourUnitIds[campaign.stageFourDropIndex ?? 0];
    return getStageFourUnit(unitId)?.rewardId ?? null;
  }
  const enemies = campaign.currentBattle.enemies ?? [];
  if (enemies.some((id) => ["mahito", "toji", "kira"].includes(id)) ||
      campaign.stageId >= 3 && enemies.some((id) => ["shin", "noi", "gold-king", "silver-king"].includes(id)))
    return "sukuna_finger";
  if (enemies.some((id) => id === "bomb-demon" || /devil/i.test(id))) return "gun_devil_fragment";
  if (enemies.includes("swamp-giant")) return "giant_spinal_fluid";
  if (enemies.includes("might-guy")) return "ninja_footwear";
  if (campaign.stageId === 2 && enemies.includes("armored-titan") && enemies.includes("colossal-titan"))
    return "giant_spinal_fluid";
  return null;
}

function claimCampaignEliteDropImpl(campaign, recipientId) {
  const dropId = eliteDropId(campaign);
  if (!dropId || campaign?.status !== "reward" || campaign.rewardPhase !== "elite_drop" ||
    !campaign.partyIds.includes(recipientId) || campaign.eventBattleSourceId) return false;
  const sourceId = campaign.rewardBattleId;
  const acquisitionSourceId = campaign.stageId === 4 && campaign.currentBattle.stageFourUnitIds?.length
    ? `${sourceId}:unit:${campaign.stageFourDropIndex ?? 0}:${campaign.currentBattle.stageFourUnitIds[campaign.stageFourDropIndex ?? 0]}` : sourceId;
  const recipient = campaign.partyStates[recipientId];
  if (!sourceId || !recipient || campaign.partyIds.some((id) => id !== recipientId &&
    campaign.partyStates[id]?.permanentEffects?.some((item) => item.id === dropId && item.sourceId === acquisitionSourceId))) return false;
  const routeAlreadyAdvanced = campaign.history?.some((entry) => entry.id === sourceId);
  if (routeAlreadyAdvanced && campaign.routeMap?.currentNodeId !== sourceId) return false;
  // A saved run can retain the reward screen after the route node was partly
  // advanced. Reattach its canonical map node before completing the reward;
  // the battle ID and history still prevent a second claim.
  const node = campaign.routeMap?.nodes?.find((entry) => entry.id === sourceId)
    ?? (campaign.activeNode?.id === sourceId ? campaign.activeNode : null);
  if (!routeAlreadyAdvanced && (!node ||
    !["locked", "pending", "entered", "in_progress", "completed"].includes(node.status))) return false;
  if (!routeAlreadyAdvanced && campaign.activeNode?.id === sourceId && node !== campaign.activeNode) {
    node.resolution ??= campaign.activeNode.resolution;
    node.battle ??= campaign.activeNode.battle;
  }
  if (!routeAlreadyAdvanced) {
    node.status = "in_progress";
    campaign.activeNode = node;
  }
  // A failed route transition must be retryable without granting the item twice.
  const existing = recipient.permanentEffects?.find((item) => item.id === dropId && item.sourceId === acquisitionSourceId);
  const granted = existing ?? (dropId === "giant_spinal_fluid"
    ? grantGiantSpinalFluid(recipient, acquisitionSourceId, campaign.stageId)
    : dropId === "gun_devil_fragment"
      ? grantGunDevilFragment(recipient, acquisitionSourceId, campaign.stageId)
      : dropId === "ninja_footwear" ? grantEventTreasure(recipient, acquisitionSourceId, dropId, campaign.stageId, "迈特凯精英战奖励")
      : grantEliteSukunaFinger(recipient, acquisitionSourceId, campaign.stageId));
  if (!granted) return false;
  const effect = recipient.permanentEffects?.find((item) => item.id === dropId && item.sourceId === acquisitionSourceId);
  if (!effect) return false;
  const unitName = campaign.stageId === 4
    ? getStageFourUnit(campaign.currentBattle.stageFourUnitIds?.[campaign.stageFourDropIndex ?? 0])?.name : null;
  effect.sourceLabel = `${unitName ?? campaign.currentBattle?.enemyNames?.[campaign.currentBattle?.enemies?.[0]] ?? campaign.currentBattle?.title ?? "精英"}战斗奖励`;
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  const offer = campaign.runCharacterState.rewardOffers?.[sourceId];
  if (campaign.stageId === 4 && (campaign.stageFourDropIndex ?? 0) + 1 < campaign.currentBattle.stageFourUnitIds.length) {
    campaign.stageFourDropIndex = (campaign.stageFourDropIndex ?? 0) + 1;
    return { effect, recipientId, status: "reward", remaining: campaign.currentBattle.stageFourUnitIds.length - campaign.stageFourDropIndex };
  }
  campaign.stageFourDropIndex = 0;
  const queueGuyIntro = () => {
    if (dropId !== "ninja_footwear") return;
    campaign.guyChallenge ??= {};
    if (!campaign.guyChallenge.unlocked && !campaign.guyChallenge.introSeen) {
      campaign.guyChallenge.introPending = true;
      campaign.status = "guy_intro";
    }
  };
  if (routeAlreadyAdvanced) {
    // The node was recorded before an interrupted reward cleanup. Keep the
    // existing route step and item instead of asking the player to claim twice.
    campaign.activeNode = null;
    campaign.currentBattle = null;
    campaign.rewardBattleId = null;
    campaign.rewardPhase = null;
    campaign.rewardBattleType = null;
    campaign.eventBattleSourceId = null;
    if (offer?.status === "awaiting_bonus") offer.status = "applied";
    if (campaign.stageId >= 2) campaign.stageTwoReward = null;
    generateRouteOptions(campaign);
    queueGuyIntro();
    return { effect, recipientId, status: campaign.status };
  }
  const status = finishRewardAndAdvance(campaign);
  if (!status) return false;
  queueGuyIntro();
  if (offer?.status === "awaiting_bonus") offer.status = "applied";
  if (campaign.stageId >= 2) campaign.stageTwoReward = null;
  return { effect, recipientId, status: campaign.status };
}

export function getCampaignTreasureOffer(campaign) {
  if (!campaign || !["event", "reward"].includes(campaign.status)) return null;
  const sourceId = campaign.status === "reward" ? campaign.eventBattleSourceId : campaign.activeNode?.id;
  const record = sourceId && campaign.runCharacterState?.eventResults?.[sourceId];
  if (record?.eventId !== "kings_treasury" || !record.data.treasureOffer || record.data.treasureOffer.claimed) return null;
  return { sourceId, ...record.data.treasureOffer };
}

function claimCampaignTreasureImpl(campaign, treasureId, recipientId) {
  const offer = getCampaignTreasureOffer(campaign);
  if (!offer || !campaign.partyIds.includes(recipientId) ||
    (campaign.status === "reward" && campaign.rewardPhase !== "treasure") ||
    (campaign.status === "event" && campaign.eventResolved)) return false;
  const record = campaign.runCharacterState.eventResults[offer.sourceId];
  const effect = claimTreasure(campaign.runCharacterState, offer.sourceId, treasureId,
    campaign.partyStates[recipientId], recipientId);
  if (!effect) return false;
  if (["vip_card", "premium_vip_card"].includes(treasureId)) activateVipCard(campaign, treasureId);
  applyRadarEssenceGrowth(campaign, 0);
  effect.sourceLabel = "王之宝库奇遇";
  effect.stageId = campaign.stageId;
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  if (campaign.status === "reward") {
    campaign.rewardPhase = "stat";
    return { ...effect, next: "stat" };
  }
  campaign.eventResolved = true;
  record.result = { treasureId, recipientId, treasure: effect.name };
  campaign.pendingEvent = record;
  campaign.activeNode.resolutionResult = record.result;
  campaign.resolvedEvents.push({ id: offer.sourceId, title: record.name, result: record.result });
  return { ...effect, next: "route" };
}

export function advanceEventEpilogue(campaign) {
  const record = campaign?.eventBattleSourceId && campaign.runCharacterState?.eventResults?.[campaign.eventBattleSourceId];
  if (campaign?.status !== "reward" || campaign.rewardPhase !== "event_epilogue" ||
    record?.eventId !== "anteiku_2" || record.data.specialRewardClaimed) return false;
  campaign.rewardPhase = "special_recipient";
  return true;
}

function claimCampaignSpecialRewardImpl(campaign, recipientId) {
  const record = campaign?.eventBattleSourceId && campaign.runCharacterState?.eventResults?.[campaign.eventBattleSourceId];
  if (campaign?.status !== "reward" || campaign.rewardPhase !== "special_recipient" ||
    !record?.data.specialRewardId || record.data.specialRewardClaimed || !campaign.partyIds.includes(recipientId)) return false;
  const reward = grantAdventureSpecialReward(campaign.partyStates[recipientId], record.sourceId, record.data.specialRewardId);
  if (!reward) return false;
  reward.stageId = campaign.stageId; reward.sourceLabel = `${record.name}奇遇奖励`;
  record.data.specialRewardClaimed = { recipientId, rewardId: reward.id };
  campaign.rewardPhase = "stat";
  return reward;
}

function claimCampaignQuinqueImpl(campaign, recipientId, rewardId) {
  const record = campaign?.eventBattleSourceId && campaign.runCharacterState?.eventResults?.[campaign.eventBattleSourceId];
  if (campaign?.status !== "reward" || campaign.rewardPhase !== "quinque" ||
    record?.eventId !== "anteiku_3" || !record.data.quinquePending || record.data.quinqueClaimed ||
    !campaign.partyIds.includes(recipientId)) return false;
  const reward = grantQuinque(campaign.partyStates[recipientId], record.sourceId, rewardId);
  if (!reward) return false;
  reward.stageId = campaign.stageId; reward.sourceLabel = `${record.name}奇遇奖励`;
  record.data.quinqueClaimed = { recipientId, rewardId };
  campaign.rewardPhase = "stat";
  return reward;
}

function claimStageTwoGiantRecipientImpl(campaign, characterId) {
  if (campaign?.stageId < 2 || campaign.status !== "reward" || campaign.rewardPhase !== "giant_recipient" ||
    !campaign.partyIds.includes(characterId) || !campaign.eventBattleSourceId) return false;
  const record = campaign.runCharacterState.eventResults[campaign.eventBattleSourceId];
  if (record?.eventId !== "giant_encirclement" || record.data.choiceId !== "giant_heart" ||
    record.status !== "awaiting_reward" || record.data.spinalFluidGranted) return false;
  const effect = grantGiantSpinalFluid(campaign.partyStates[characterId], record.sourceId, campaign.stageId);
  if (!effect) return false;
  record.data.spinalFluidGranted = true;
  record.data.spinalFluidRecipientId = characterId;
  campaign.rewardPhase = "stat";
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  return { characterId, effect };
}

export function claimStageTwoStatReward(campaign, characterId, statId) {
  const offer = getCampaignRewardOffer(campaign);
  const recipientIds = offer?.recipientIds ?? campaign?.partyIds?.slice(0, 2) ?? [];
  const expectedCharacterId = recipientIds[offer?.assignments.length ?? 0];
  if (campaign?.stageId < 2 || campaign.status !== "reward" || campaign.rewardPhase !== "stat" ||
    !offer || offer.phase !== "stat" || characterId !== expectedCharacterId ||
    !offer.choices.includes(statId) || offer.assignments.some((item) => item.characterId === characterId ||
      campaign.stageId < 4 && item.statId === statId)) return false;
  const state = campaign.partyStates[characterId];
  const upgrade = STAGE_TWO_STAT_UPGRADES.find((item) => item.id === statId);
  if (!state || !upgrade) return false;
  state[statId] += upgrade.value;
  state.statPointChoices ??= { maxHp: 0, atk: 0, def: 0, spd: 0 };
  state.statPointChoices[statId] = (state.statPointChoices[statId] ?? 0) + 1;
  state.currentHp = Math.min(state.maxHp, state.currentHp);
  offer.assignments.push({ characterId, statId });
  if (offer.assignments.length < recipientIds.length)
    return { phase: "stat", remaining: recipientIds.length - offer.assignments.length };
  offer.phase = "complete";
  if (eliteDropId(campaign)) {
    campaign.rewardPhase = "elite_drop";
    return { phase: "elite_drop" };
  }
  if (campaign.rewardBattleType === "elite") {
    campaign.rewardPhase = "bonus";
    offer.eliteAssignments ??= [];
    return { phase: "bonus" };
  }
  const status = finishRewardAndAdvance(campaign);
  campaign.stageTwoReward = null;
  return { phase: "complete", status };
}

export function claimStageTwoEliteSkill(campaign, characterId, skillId) {
  if (campaign?.stageId < 2 || campaign.status !== "reward" || campaign.rewardPhase !== "bonus" ||
    !campaign.stageTwoReward || !campaign.partyIds.includes(characterId)) return false;
  const offer = campaign.stageTwoReward;
  offer.eliteAssignments ??= [];
  if (offer.eliteAssignments.some((item) => item.characterId === characterId) ||
    campaign.partyIds[offer.eliteAssignments.length] !== characterId) return false;
  const state = campaign.partyStates[characterId];
  if (!getSkillTrainingChoices(state).includes(skillId)) return false;
  const sourceId = `stage2-elite:${campaign.rewardBattleId}:${characterId}`;
  const trained = getUpgradeableSkills(state).length
    ? upgradeActiveSkill(state, skillId, sourceId)
    : learnActiveSkill(state, skillId, sourceId);
  if (!trained) return false;
  offer.eliteAssignments.push({ characterId, skillId });
  if (offer.eliteAssignments.length < campaign.partyIds.length) return { phase: "bonus", remaining: campaign.partyIds.length - offer.eliteAssignments.length };
  const status = finishRewardAndAdvance(campaign);
  campaign.stageTwoReward = null;
  return { phase: "complete", status };
}

export function claimStageTwoEliteSkip(campaign, characterId = campaign?.partyIds?.[campaign?.stageTwoReward?.eliteAssignments?.length ?? 0]) {
  if (campaign?.stageId < 2 || campaign.status !== "reward" || campaign.rewardPhase !== "bonus" ||
    !campaign.stageTwoReward || campaign.partyIds[campaign.stageTwoReward.eliteAssignments?.length ?? 0] !== characterId ||
    (getSkillTrainingChoices(campaign.partyStates[characterId]).length && !canDeclineNewSkill(campaign.partyStates[characterId]))) return false;
  const offer = campaign.stageTwoReward;
  offer.eliteAssignments ??= [];
  offer.eliteAssignments.push({ characterId, skipped: true });
  if (offer.eliteAssignments.length < campaign.partyIds.length) return { phase: "bonus", remaining: campaign.partyIds.length - offer.eliteAssignments.length };
  const status = finishRewardAndAdvance(campaign);
  campaign.stageTwoReward = null;
  return { phase: "complete", status };
}

function claimCampaignRewardImpl(campaign, choiceId, extraChoiceId = null, skillId = null) {
  if (!campaign || campaign.status !== "reward" || !campaign.runCharacterState || !campaign.rewardBattleId) return false;
  const offer = getCampaignRewardOffer(campaign);
  if (!offer) return false;
  if (campaign.rewardPhase === "stat") {
    const result = campaign.eventBattleSourceId
      ? applyAdventureBattleStatReward(campaign.runCharacterState, campaign.eventBattleSourceId, choiceId)
      : applyBattleStatReward(campaign.runCharacterState, campaign.rewardBattleId, choiceId);
    if (!result) return false;
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    if (result.status === "awaiting_bonus" || (result.status === "applied" && eliteDropId(campaign))) {
      campaign.rewardPhase = eliteDropId(campaign) ? "elite_drop" : "bonus";
      if (campaign.activeNode) campaign.activeNode.rewardStatus = campaign.rewardPhase;
      return { phase: campaign.rewardPhase, result };
    }
    if (result.status !== "applied" && result.status !== "completed") return { phase: "stat", result };
    if (campaign.activeNode) campaign.activeNode.rewardStatus = "claimed";
    return { phase: "complete", result, status: finishRewardAndAdvance(campaign) };
  }
  if (campaign.rewardPhase === "bonus") {
    const result = campaign.eventBattleSourceId
      ? applyAdventureBattleBonusReward(campaign.runCharacterState, campaign.eventBattleSourceId, choiceId, skillId)
      : applyBattleBonusReward(campaign.runCharacterState, campaign.rewardBattleId, choiceId, skillId);
    if (!result) return false;
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    if (campaign.activeNode) campaign.activeNode.rewardStatus = "claimed";
    return { phase: "complete", result, status: finishRewardAndAdvance(campaign) };
  }
  return false;
}

export function getRouteOptions(campaign) {
  return campaign?.status === "route" ? legalChildren(campaign).filter((node) => node.status === "pending") : [];
}

export function getRouteMap(campaign) {
  return campaign?.routeMap ?? null;
}

export function chooseRoute(campaign, nodeId) {
  if (!campaign || campaign.status !== "route") return null;
  const node = getRouteOptions(campaign).find((option) => option.id === nodeId && option.status === "pending");
  if (!node) return null;
  const current = campaign.routeMap.nodes.find((entry) => entry.id === campaign.routeMap.currentNodeId);
  if (!current || !current.nextNodeIds.includes(node.id)) return null;
  const eventResults = campaign.runCharacterState?.eventResults;
  const hadEventResult = Boolean(eventResults && Object.hasOwn(eventResults, node.id));
  const previous = {
    edgeCount: campaign.routeMap.visitedEdges.length,
    nodeStatus: node.status, nodeResolution: node.resolution, nodeBattle: node.battle,
    activeNode: campaign.activeNode, activeEventType: campaign.activeEventType,
    pendingEvent: campaign.pendingEvent, eventResolved: campaign.eventResolved,
    currentBattle: campaign.currentBattle, battleNumber: campaign.battleNumber,
    consecutiveWithoutBattle: campaign.consecutiveWithoutBattle,
    combatLaunched: campaign.combatLaunched, status: campaign.status,
    eliteEncounterCount: campaign.eliteEncounterHistory?.length ?? 0,
    stageFourEncounterCount: campaign.stageFourEncounterHistory?.length ?? 0,
    chapter3FirstEncounterAssigned: campaign.chapter3FirstEncounterAssigned,
    stage2AdventureCount: campaign.stage2AdventureCount,
    stage3AdventureCount: campaign.stage3AdventureCount,
    foundMoneyTreasury: campaign.runCharacterState?.eventSeries?.foundMoneyTreasury
      ? { ...campaign.runCharacterState.eventSeries.foundMoneyTreasury } : null,
    eventResult: eventResults?.[node.id],
  };
  try {
    campaign.routeMap.visitedEdges.push({ from: current.id, to: node.id });
    node.status = "entered";
    campaign.activeNode = node;
    node.status = "in_progress";
    if (node.type === "battle") {
      return enterBattle(campaign, node, "normal");
    }
    if (node.type === "elite") return enterBattle(campaign, node, "elite");
    if (node.type === "demon") return enterBattle(campaign, node, "boss");
    if (node.type === "shop") {
      node.resolution = "shop";
      campaign.activeShop = { nodeId: node.id, stageId: campaign.stageId,
        slots: generateShopInventory(`${campaign.routeMap.seed}:${node.id}`, campaign.stageId,
          { hakariBookUnlocked: Boolean(campaign.hakariBookUnlocked),
            sealedHeadUnlocked: Boolean(campaign.sealedCard),
            sealedHeadOwned: Boolean(campaign.sealedCard?.headOwnerId),
            ownedUniqueIds: Object.values(TREASURE_DATA).filter((item) => item.unique && ownsPartyTreasure(campaign, item.id)).map((item) => item.id),
            mysteryCardOwned: Boolean(campaign.sealedCard),
            prisonRealmGuaranteed: campaign.essence >= 130 && !campaign.partyIds.includes("gojo"),
            prisonRealmUnavailable: campaign.partyIds.includes("gojo") }), purchases: [] };
      campaign.status = "shop";
      registerShopEntry(campaign, node.id);
      return { type: "shop", shop: campaign.activeShop };
    }

    if (node.type === "campfire") {
      node.resolution = "campfire";
      campaign.activeEventType = "campfire";
      campaign.pendingEvent = null;
    } else {
      campaign.activeEventType = "adventure";
      if (campaign.stageId === 3 && !campaign.chapter3FirstEncounterAssigned) {
        campaign.chapter3FirstEncounterAssigned = true;
        if (node.type === "question") campaign.stage3AdventureCount = (campaign.stage3AdventureCount ?? 0) + 1;
        campaign.pendingEvent = { sourceId: node.id, eventId: "trial_land", name: "试炼之地",
          description: "道路上，是无尽的试炼", image: "assets/events/event_trial_land.png",
          status: "pending", type: "trial", data: { stageId: 3 } };
        campaign.runCharacterState.eventResults[node.id] = campaign.pendingEvent;
      } else {
        const partyStates = campaign.partyIds.map((id) => campaign.partyStates[id]);
        const moneyChain = campaign.runCharacterState.eventSeries.foundMoneyTreasury;
        if (campaign.stageId === 2) campaign.stage2AdventureCount = (campaign.stage2AdventureCount ?? 0) + 1;
        if (campaign.stageId === 3 && node.type === "question")
          campaign.stage3AdventureCount = (campaign.stage3AdventureCount ?? 0) + 1;
        const forceTreasury = campaign.stageId === 2 && moneyChain?.pending && !moneyChain.forced && campaign.stage2AdventureCount === 3;
        const leftGamble = Object.values(campaign.runCharacterState.eventResults).some((entry) =>
          ["gamble", "gamble_2"].includes(entry.eventId) && entry.status === "completed" && entry.result?.quit);
        const eligible = getAvailableAdventureEventIds(campaign.runCharacterState,
          campaign.step, partyStates, campaign.stageId);
        const forceSlotMachine = campaign.stageId === 3 && campaign.stage3AdventureCount === 2 && leftGamble && eligible.includes("slot_machine");
        const stageFourSlot = campaign.stageId === 4 && eligible.includes("slot_machine") &&
          (eligible.length === 1 || campaign.random() < .5);
        const eventId = forceSlotMachine || stageFourSlot ? "slot_machine"
          : forceTreasury ? "kings_treasury" : chooseAdventureEventId(campaign.runCharacterState,
            campaign.random, campaign.step, partyStates, campaign.stageId,
            [...(campaign.stageId === 2 && moneyChain?.pending && !moneyChain.forced ? ["kings_treasury"] : []),
              ...(campaign.stageId === 4 ? ["slot_machine"] : [])]);
        campaign.pendingEvent = createAdventureEventResult(campaign.runCharacterState, node.id, eventId, campaign.random, partyStates, campaign.stageId);
        if (forceTreasury && campaign.pendingEvent) {
          moneyChain.forced = true;
          moneyChain.pending = false;
          campaign.pendingEvent.data.moneyBuff = true;
          campaign.runCharacterState.eventResults[node.id].data.moneyBuff = true;
        }
        if (eventId === "anteiku_2") {
          campaign.runCharacterState.eventSeries.anteiku ??= {};
          campaign.runCharacterState.eventSeries.anteiku.chapter2Triggered = true;
        }
      }
      node.resolution = campaign.pendingEvent.eventId;
    }
    campaign.eventResolved = false;
    campaign.status = "event";
    return { type: "event", event: campaign.pendingEvent, symbol: node.type === "question" ? "?" : "campfire" };
  } catch (error) {
    campaign.routeMap.visitedEdges.length = previous.edgeCount;
    node.status = previous.nodeStatus;
    node.resolution = previous.nodeResolution;
    node.battle = previous.nodeBattle;
    campaign.activeNode = previous.activeNode;
    campaign.activeEventType = previous.activeEventType;
    campaign.pendingEvent = previous.pendingEvent;
    campaign.eventResolved = previous.eventResolved;
    campaign.currentBattle = previous.currentBattle;
    campaign.battleNumber = previous.battleNumber;
    campaign.consecutiveWithoutBattle = previous.consecutiveWithoutBattle;
    campaign.combatLaunched = previous.combatLaunched;
    campaign.status = previous.status;
    if (campaign.eliteEncounterHistory) campaign.eliteEncounterHistory.length = previous.eliteEncounterCount;
    if (campaign.stageFourEncounterHistory) campaign.stageFourEncounterHistory.length = previous.stageFourEncounterCount;
    campaign.chapter3FirstEncounterAssigned = previous.chapter3FirstEncounterAssigned;
    campaign.stage2AdventureCount = previous.stage2AdventureCount;
    campaign.stage3AdventureCount = previous.stage3AdventureCount;
    if (previous.foundMoneyTreasury)
      campaign.runCharacterState.eventSeries.foundMoneyTreasury = previous.foundMoneyTreasury;
    if (eventResults) {
      if (hadEventResult) eventResults[node.id] = previous.eventResult;
      else delete eventResults[node.id];
    }
    throw error;
  }
}

export function resolveRouteEvent(campaign) {
  if (!campaign || campaign.status !== "event" || campaign.eventResolved) return null;
  if (campaign.activeEventType === "campfire") return false;
  const record = campaign.pendingEvent;
  if (record?.containsBattle) return false;
  const choices = record?.data?.statChoices ?? record?.data?.skillChoices ?? [];
  const result = resolveCampaignEvent(campaign, choices[0] ?? null);
  return result ? { event: record, result: record.result, playerHp: campaign.playerHp } : null;
}

function resolveCampaignEventImpl(campaign, choiceId = null, skillId = null) {
  if (!campaign || campaign.status !== "event" || campaign.eventResolved || !campaign.activeNode) return false;
  campaign.lastRadarRewards = [];
  let result;
  if (campaign.activeEventType === "campfire") {
    result = resolveCampfire(campaign.runCharacterState, campaign.activeNode.id, choiceId, skillId);
    if (result && choiceId === "rest") recordMoonlightRest(campaign);
  } else {
    const record = campaign.runCharacterState.eventResults[campaign.activeNode.id];
    if (record?.eventId === "old_scroll_2" && choiceId?.startsWith("scroll_recipient|")) return false;
    if (record?.eventId === "old_scroll_2" && choiceId === "scroll_mountain" && ownsPartyTreasure(campaign, "moonlight_box")) return false;
    if (record?.eventId === "scroll" && choiceId === "scroll_follow" && record.status === "pending" && record.data.scrollPhase === "intro") {
      record.data.scrollPhase = campaign.partyIds.length > 1 ? "recipient" : "skill";
      campaign.pendingEvent = record;
      return { ...record, result: { continued: true } };
    }
    if (["scroll", "old_scroll_2"].includes(record?.eventId) && typeof choiceId === "string" &&
      choiceId.startsWith("scroll_recipient|")) {
      const recipientId = choiceId.split("|")[1];
      const recipient = campaign.partyStates[recipientId];
      if (!campaign.partyIds.includes(recipientId) || record.status !== "pending" || record.data.recipientId ||
        !recipient || (record.eventId === "scroll" ? !getUnlearnedActiveSkills(recipient).length :
          !recipient.learnedActiveSkills.length)) return false;
      record.data.recipientId = recipientId;
      if (record.eventId === "scroll") {
        record.data.skillChoices = getUnlearnedActiveSkills(recipient);
        record.data.scrollPhase = "skill";
      }
      campaign.pendingEvent = record;
      if (record.eventId === "scroll") return { ...record, result: { continued: true } };
      choiceId = "scroll_mountain";
    }
    if (campaign.stageId >= 2 && record?.eventId === "scroll" && choiceId !== "scroll_leave" && !record.data.recipientId) return false;
    const gambleRecipientId = record?.type === "gamble" && choiceId?.startsWith("gamble_recipient|")
      ? choiceId.split("|")[1] : record?.type === "gamble" ? record.data.recipientId : null;
    if (gambleRecipientId && !campaign.partyIds.includes(gambleRecipientId)) return false;
    const seaRecipientId = record?.eventId === "sea_beyond" && choiceId?.startsWith("sea_recipient|")
      ? choiceId.split("|")[1] : record?.eventId === "sea_beyond_2" && choiceId === "sea_stay"
        ? campaign.runCharacterState.eventSeries.sea?.recipientId : record?.eventId === "sea_beyond"
          ? record.data.recipientId : null;
    if (seaRecipientId && !campaign.partyIds.includes(seaRecipientId)) return false;
    const recipient = gambleRecipientId ? campaign.partyStates[gambleRecipientId]
      : seaRecipientId ? campaign.partyStates[seaRecipientId]
      : ["scroll", "old_scroll_2"].includes(record?.eventId) && record.data.recipientId
        ? campaign.partyStates[record.data.recipientId] : campaign.runCharacterState;
    result = resolveAdventureEvent(campaign.runCharacterState, campaign.activeNode.id, choiceId, campaign.random,
      recipient, campaign.partyIds.map((id) => campaign.partyStates[id]));
  }
  if (!result) return false;
  campaign.pendingEvent = campaign.runCharacterState.eventResults[campaign.activeNode.id] ?? campaign.pendingEvent;
  applyRadarEssenceGrowth(campaign, 0);
  if (result.result?.vipTicket) campaign.vipTrialTicket = { used: false, shopId: null, multiplier: .6 };
  if (result.result?.treasureId === "premium_vip_card") activateVipCard(campaign, "premium_vip_card");
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  const eventRecord = campaign.runCharacterState.eventResults[campaign.activeNode.id];
  if (eventRecord && result.result?.essenceGain > 0) {
    const amount = result.result.essenceGain;
    campaign.essence = (campaign.essence ?? 0) + amount;
    campaign.lastRadarRewards = [];
    applyRadarEssenceGrowth(campaign, amount);
    campaign.essenceHistory ??= [];
    campaign.essenceHistory.push({ eventId: eventRecord.eventId, sourceId: eventRecord.sourceId,
      stageId: campaign.stageId, amount, reason: eventRecord.eventId });
  }
  if (campaign.activeEventType === "adventure" && ["pending", "pending_battle", "awaiting_treasure"].includes(eventRecord?.status)) return result;
  if (campaign.stageId >= 2 && campaign.activeEventType === "adventure" && eventRecord?.status === "completed") {
    const appliedTo = [];
    for (const id of campaign.partyIds) {
      if (id !== campaign.playerId && applyAdventurePartyOutcome(campaign.partyStates[id], eventRecord)) appliedTo.push(id);
    }
    if (appliedTo.length) eventRecord.data.sharedWith = appliedTo;
  }
  campaign.eventResolved = true;
  campaign.activeNode.resolutionResult = result;
  campaign.resolvedEvents.push({ id: campaign.activeNode.id, title: campaign.activeEventType === "campfire" ? "篝火" : campaign.pendingEvent?.name, result });
  return result;
}

export function finishGuyIntro(campaign) {
  if (campaign?.status !== "guy_intro" || !campaign.guyChallenge?.introPending && !campaign.guyChallenge?.unlocked) return false;
  campaign.guyChallenge.introPending = false;
  campaign.guyChallenge.introSeen = true;
  campaign.guyChallenge.unlocked = true;
  campaign.status = "route";
  return true;
}

export function canStartAncientChallenge(campaign, id) {
  return Boolean(campaign?.status === "event" && campaign.activeEventType === "campfire" &&
    campaign.activeNode?.type === "campfire" && !campaign.activeNode.hiddenChallengeUsed && !campaign.eventResolved &&
    hiddenChallengeAvailable(campaign, id));
}

export function beginAncientChallenge(campaign, id) {
  if (!canStartAncientChallenge(campaign, id)) return false;
  const rule = ANCIENT_CHALLENGES[id];
  campaign.activeNode.hiddenChallengeUsed = true;
  (campaign.ancientChallenges ??= {})[id] = { attempted: true };
  campaign.challengeHpSnapshot = Object.fromEntries(campaign.partyIds.map((memberId) => [memberId, campaign.partyStates[memberId].currentHp]));
  campaign.currentBattle = { id: `ancient:${id}:${campaign.routeMap.seed}`, type: "boss", ancientChallenge: id,
    number: ++campaign.battleNumber, title: rule.name, enemies: [id], enemyGrowthExemptIds: [id] };
  campaign.combatLaunched = false;
  campaign.status = "combat";
  return true;
}

export function claimGiantHomeReward(campaign, recipientId) {
  if (!campaign?.pendingGiantHomeReward || campaign.status !== "settlement" || !campaign.partyIds.includes(recipientId)) return false;
  const member = campaign.partyStates[recipientId];
  member.extraPassiveSkillIds ??= [];
  if (member.extraPassiveSkillIds.includes("giant-home")) return false;
  member.extraPassiveSkillIds.push("giant-home");
  member.skillHistory.push({ skillId: "giant-home", level: 1, kind: "learn", sourceId: campaign.currentBattle.id });
  campaign.pendingGiantHomeReward = false;
  return true;
}

export function canChallengeGuyAtCampfire(campaign) {
  return Boolean(campaign?.status === "event" && campaign.activeEventType === "campfire" &&
    campaign.activeNode?.type === "campfire" && !campaign.activeNode.hiddenChallengeUsed && !campaign.eventResolved &&
    campaign.guyChallenge?.unlocked && !campaign.guyChallenge.attempted);
}

export function beginGuyCampfireChallenge(campaign) {
  if (!canChallengeGuyAtCampfire(campaign)) return false;
  campaign.activeNode.hiddenChallengeUsed = true;
  campaign.guyChallenge.attempted = true;
  campaign.challengeHpSnapshot = Object.fromEntries(campaign.partyIds.map((id) => [id, campaign.partyStates[id].currentHp]));
  campaign.currentBattle = { id: `guy-challenge:${campaign.routeMap.seed}`, type: "event", hiddenGuy: true,
    number: ++campaign.battleNumber, step: campaign.step, stageStep: campaign.stageStep,
    title: "凯的约定", location: "青春之舞", enemies: ["might-guy"],
    enemyNames: { "might-guy": "迈特凯" },
    enemyBaseStats: { "might-guy": { hp: 3000, atk: 320, def: 140, spd: 300 } },
    enemyGrowthExemptIds: ["might-guy"] };
  campaign.combatLaunched = false;
  campaign.status = "combat";
  return true;
}

export function claimEightGatesReward(campaign, recipientId) {
  if (!campaign?.pendingEightGatesReward || campaign.status !== "settlement" ||
      campaign.settlementNext !== "guy_win" || !campaign.partyIds.includes(recipientId)) return false;
  const member = campaign.partyStates?.[recipientId];
  if (!member || member.extraPassiveSkillIds?.includes("eight-gates")) return false;
  member.extraPassiveSkillIds ??= []; member.extraPassiveSkillIds.push("eight-gates");
  member.skillLevels ??= {}; member.skillLevels["eight-gates"] = 1;
  member.skillHistory ??= []; member.skillHistory.push({ skillId: "eight-gates", level: 1,
    sourceId: campaign.currentBattle.id, kind: "learn" });
  campaign.pendingEightGatesReward = false; campaign.guyChallenge.rewarded = true;
  return { skillId: "eight-gates", recipientId, level: 1 };
}

export function getMakimaRewardOffer(campaign) {
  const offer = campaign?.pendingMakimaReward;
  if (!offer || campaign.status !== "settlement") return null;
  if (offer.phase === "skill") {
    const choices = campaign.partyIds.flatMap((id) => getSkillTrainingChoices(campaign.partyStates[id])
      .map((skillId) => ({ recipientId: id, skillId })));
    if (!choices.length) offer.phase = "treasure";
    else return { phase: "skill", choices };
  }
  if (offer.phase === "treasure") {
    if (!offer.treasureChoices) {
      const pool = [GIANT_SPINAL_FLUID, GUN_DEVIL_FRAGMENT,
        ...Object.values(TREASURE_DATA).filter((item) => item.grade === "rare" && item.rewardPool !== false)];
      const choiceCount = Math.min(3, pool.length);
      offer.treasureChoices = [];
      while (offer.treasureChoices.length < choiceCount) {
        const index = Math.min(pool.length - 1, Math.floor(campaign.random() * pool.length));
        offer.treasureChoices.push(pool.splice(index, 1)[0].id);
      }
    }
    return { phase: "treasure", number: offer.treasureClaims.length + 1,
      choices: offer.treasureChoices.map((id) => id) };
  }
  if (offer.phase === "stat") {
    if (!offer.statChoices) {
      const random = createSeededRandom(`makima-stat:${campaign.currentBattle?.id}:${offer.statIndex}`);
      const pool = [...STAGE_TWO_STAT_UPGRADES];
      offer.statChoices = [];
      while (offer.statChoices.length < 3)
        offer.statChoices.push(pool.splice(Math.floor(random() * pool.length), 1)[0].id);
    }
    const recipientId = offer.statIndex < 3 ? campaign.playerId
      : campaign.partyIds.find((id) => id !== campaign.playerId);
    return { phase: "stat", recipientId, number: offer.statIndex < 3 ? offer.statIndex + 1 : offer.statIndex - 2,
      total: recipientId === campaign.playerId ? 3 : 5,
      choices: offer.statChoices.map((id) => STAGE_TWO_STAT_UPGRADES.find((item) => item.id === id)) };
  }
  return { phase: "passive", recipientId: campaign.partyIds.find((id) => id !== campaign.playerId) };
}

export function claimMakimaSkillReward(campaign, recipientId, skillId) {
  const offer = getMakimaRewardOffer(campaign);
  if (offer?.phase !== "skill" || !offer.choices.some((choice) => choice.recipientId === recipientId && choice.skillId === skillId)) return false;
  const member = campaign.partyStates[recipientId];
  const sourceId = `makima:${campaign.currentBattle.id}:skill`;
  const result = getUpgradeableSkills(member).includes(skillId)
    ? upgradeActiveSkill(member, skillId, sourceId) : learnActiveSkill(member, skillId, sourceId);
  if (!result) return false;
  campaign.pendingMakimaReward.phase = "treasure";
  return result;
}

function claimMakimaTreasureRewardImpl(campaign, recipientId, treasureId) {
  const offer = getMakimaRewardOffer(campaign);
  if (offer?.phase !== "treasure" || !campaign.partyIds.includes(recipientId) || !offer.choices.includes(treasureId)) return false;
  const sourceId = `makima:${campaign.currentBattle.id}:treasure:${offer.number}`;
  const result = grantEventTreasure(campaign.partyStates[recipientId], sourceId, treasureId,
    campaign.stageId, `玛奇玛战斗奖励第 ${offer.number} 次`);
  if (!result) return false;
  applyRadarEssenceGrowth(campaign, 0);
  campaign.pendingMakimaReward.treasureClaims.push({ recipientId, treasureId, sourceId });
  campaign.pendingMakimaReward.treasureChoices = null;
  if (campaign.pendingMakimaReward.treasureClaims.length >= 2) campaign.pendingMakimaReward.phase = "stat";
  return result;
}

export function claimMakimaStatReward(campaign, recipientId, statId) {
  const offer = getMakimaRewardOffer(campaign);
  const upgrade = STAGE_TWO_STAT_UPGRADES.find((item) => item.id === statId);
  if (offer?.phase !== "stat" || offer.recipientId !== recipientId ||
      !offer.choices.some((choice) => choice.id === statId) || !upgrade) return false;
  const member = campaign.partyStates[recipientId];
  member[statId] += upgrade.value;
  member.statPointChoices ??= { maxHp: 0, atk: 0, def: 0, spd: 0 };
  member.statPointChoices[statId] += 1;
  member.currentHp = Math.min(member.currentHp, member.maxHp);
  campaign.pendingMakimaReward.statIndex += 1;
  campaign.pendingMakimaReward.statChoices = null;
  if (campaign.pendingMakimaReward.statIndex >= 8) {
    const alreadyPaid = campaign.essenceHistory?.some((entry) => entry.battleId === campaign.currentBattle.id);
    if (!alreadyPaid) awardBattleEssence(campaign);
    campaign.pendingMakimaReward.essenceClaimed = true;
    campaign.pendingMakimaReward.phase = "passive";
  }
  return { recipientId, statId, amount: upgrade.value };
}

export function claimMakimaPassiveReward(campaign) {
  const offer = getMakimaRewardOffer(campaign);
  if (offer?.phase !== "passive") return false;
  const member = campaign.partyStates[offer.recipientId];
  const upgraded = member ? upgradePassiveSkill(member, `makima:${campaign.currentBattle.id}:passive`) : false;
  campaign.makimaRewardClaimed = true;
  campaign.pendingMakimaReward = null;
  return { recipientId: offer.recipientId, upgraded: upgraded || null };
}

export function canChallengeArimaAtCampfire(campaign) {
  const anteiku = campaign?.runCharacterState?.eventSeries?.anteiku;
  return Boolean(campaign?.status === "event" && campaign.activeEventType === "campfire" &&
    campaign.activeNode?.type === "campfire" && !campaign.activeNode.hiddenChallengeUsed && !campaign.eventResolved &&
    (anteiku?.chapter2Triggered || anteiku?.chapter2Completed || ownedTreasureCount(campaign) >= 8) &&
    !anteiku?.chapter3Completed && !anteiku?.chapter3Attempted);
}

export function ownedTreasureCount(campaign) {
  const ids = new Set([...Object.keys(TREASURE_DATA), GIANT_SPINAL_FLUID.id, GUN_DEVIL_FRAGMENT.id]);
  return (campaign?.partyIds ?? []).reduce((count, id) => count +
    (campaign.partyStates?.[id]?.permanentEffects ?? []).filter((effect) => ids.has(effect.id)).length, 0);
}

export function beginArimaCampfireChallenge(campaign) {
  if (!canChallengeArimaAtCampfire(campaign)) return false;
  const node = campaign.activeNode;
  const anteiku = (campaign.runCharacterState.eventSeries.anteiku ??= {});
  const previousChoice = anteiku.lastChoice;
  const previousResolution = node.resolution;
  const record = createAdventureEventResult(campaign.runCharacterState, node.id, "anteiku_3",
    campaign.random, campaign.partyIds.map((id) => campaign.partyStates[id]), campaign.stageId);
  if (!record) return false;
  campaign.activeEventType = "adventure";
  campaign.pendingEvent = record;
  if (resolveCampaignEvent(campaign, "anteiku_arima")) {
    const battle = startCampaignEventBattle(campaign);
    if (battle) {
      anteiku.chapter3Attempted = true;
      node.hiddenChallengeUsed = true;
      campaign.currentBattle.hiddenArima = true;
      campaign.challengeHpSnapshot = Object.fromEntries(campaign.partyIds.map((id) => [id, campaign.partyStates[id].currentHp]));
      return battle;
    }
  }
  delete campaign.runCharacterState.eventResults[node.id];
  anteiku.lastChoice = previousChoice;
  node.resolution = previousResolution;
  campaign.activeEventType = "campfire";
  campaign.pendingEvent = null;
  return false;
}

export function getActiveCampfireOptions(campaign) {
  if (!campaign || campaign.status !== "event" || campaign.activeEventType !== "campfire") return null;
  return getCampfireOptions(campaign.runCharacterState);
}

export function getStageTwoCampfireOptions(campaign) {
  if (campaign?.status !== "event" || campaign.activeEventType !== "campfire" ||
      (campaign.stageId < 2 && campaign.partyIds.length < 2)) return null;
  return campaign.partyIds.map((id) => ({ characterId: id, ...{ options: getCampfireOptions(campaign.partyStates[id]) } }));
}

export function getApocalypseUpgradeOffer(campaign) {
  if (campaign?.status !== "event" || campaign.activeEventType !== "campfire" || campaign.eventResolved) return null;
  const holderId = campaign.partyIds.find((id) => campaign.partyStates[id]?.extraPassiveSkillIds?.includes("apocalypse-knight") &&
    (campaign.partyStates[id].skillLevels?.["apocalypse-knight"] ?? 1) === 1);
  if (!holderId) return null;
  return { holderId, fragments: fragmentCount(campaign), required: 4 };
}

export function upgradeApocalypseAtCampfire(campaign) {
  const offer = getApocalypseUpgradeOffer(campaign);
  if (!offer || offer.fragments < offer.required) return false;
  const sacrifices = [];
  for (const id of campaign.partyIds) for (const effect of campaign.partyStates[id].permanentEffects)
    if (effect.id === "gun_devil_fragment" && sacrifices.length < offer.required) sacrifices.push({ id, effect });
  if (sacrifices.length !== offer.required) return false;
  for (const { id, effect } of sacrifices) {
    const member = campaign.partyStates[id];
    member.permanentEffects.splice(member.permanentEffects.indexOf(effect), 1);
    for (const stat of ["atk", "def", "spd"]) member[stat] = Math.max(0, member[stat] - (effect[stat] ?? 0));
    member.maxHp = Math.max(1, member.maxHp - (effect.maxHp ?? 0));
    member.currentHp = Math.min(member.currentHp, member.maxHp);
  }
  const holder = campaign.partyStates[offer.holderId];
  holder.skillLevels ??= {};
  holder.skillHistory ??= [];
  holder.skillLevels["apocalypse-knight"] = 2;
  holder.skillHistory.push({ skillId: "apocalypse-knight", level: 2,
    sourceId: `campfire:${campaign.activeNode.id}`, kind: "fragment-sacrifice" });
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  const result = { choiceId: "upgrade_apocalypse", holderId: offer.holderId, level: 2,
    sacrifices: sacrifices.map(({ id, effect }) => ({ characterId: id, sourceId: effect.sourceId, maxHp: effect.maxHp })) };
  campaign.eventResolved = true;
  campaign.activeNode.resolutionResult = result;
  campaign.resolvedEvents.push({ id: campaign.activeNode.id, title: "篝火", result });
  return result;
}

export function resolveStageTwoCampfire(campaign, choiceId, skillChoices = {}) {
  if (campaign?.status !== "event" || campaign.activeEventType !== "campfire" || campaign.eventResolved) return false;
  const sourceId = campaign.activeNode?.id;
  const members = getStageTwoCampfireOptions(campaign);
  if (!sourceId || !members || !["rest", "skill_upgrade"].includes(choiceId)) return false;
  if (choiceId === "skill_upgrade" && members.some(({ characterId, options }) => {
    if (!options[1].enabled) return false;
    const first = Array.isArray(skillChoices[characterId]) ? skillChoices[characterId][0] : skillChoices[characterId];
    return first === "__skip_new_skill__" ? !canDeclineNewSkill(campaign.partyStates[characterId])
      : !options[1].skills.some((entry) => entry.skillId === first);
  })) return false;
  if (choiceId === "skill_upgrade" && members.some(({ characterId, options }) => options[1].enabled &&
      !resolveCampfire(structuredClone(campaign.partyStates[characterId]), sourceId, choiceId,
        skillChoices[characterId] ?? null, { skipCoffeeGrowth: true }))) return false;
  const results = [];
  for (const { characterId, options } of members) {
    const state = campaign.partyStates[characterId];
    if (choiceId === "skill_upgrade" && !options[1].enabled) continue;
    const result = resolveCampfire(state, sourceId, choiceId, skillChoices[characterId] ?? null, { skipCoffeeGrowth: true });
    if (!result) return false;
    results.push({ characterId, result });
  }
  if (choiceId === "rest") {
    recordMoonlightRest(campaign);
    const coffeeMaxHpGain = campaign.partyIds.reduce((total, id) => total +
      campaign.partyStates[id].permanentEffects.filter((effect) => effect.id === "drip_coffee").length * 150, 0);
    for (const { characterId, result } of results) {
      campaign.partyStates[characterId].maxHp += coffeeMaxHpGain;
      if (coffeeMaxHpGain) campaign.partyStates[characterId].permanentEffects.push({
        id: "drip_coffee_growth", name: "挂耳咖啡·篝火成长", sourceId: `campfire:${sourceId}`,
        maxHp: coffeeMaxHpGain, sourceLabel: "篝火回血" });
      result.coffeeMaxHpGain = coffeeMaxHpGain;
      result.maxHp = campaign.partyStates[characterId].maxHp;
    }
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    campaign.playerHp = campaign.runCharacterState.currentHp;
  }
  campaign.eventResolved = true;
  campaign.activeNode.resolutionResult = { choiceId, results };
  campaign.resolvedEvents.push({ id: sourceId, title: "篝火", result: campaign.activeNode.resolutionResult });
  return campaign.activeNode.resolutionResult;
}

export function startCampaignEventBattle(campaign) {
  if (!campaign || campaign.status !== "event" || campaign.eventResolved || campaign.activeEventType !== "adventure" || !campaign.pendingEvent?.containsBattle || !campaign.activeNode) return false;
  const started = startAdventureBattle(campaign.runCharacterState, campaign.activeNode.id);
  if (!started) return false;
  campaign.eventBattleSourceId = campaign.activeNode.id;
  campaign.activeNode.resolution = started.battleType;
  campaign.currentBattle = campaign.pendingEvent.eventId === "giant_encirclement"
    ? {
      number: campaign.completedBattles + 1, step: campaign.step, type: "event",
      title: "戴娜", location: "巨人包围之地", description: "击败戴娜和她召唤的巨人。",
      enemies: ["dina"], enemyNames: { dina: "戴娜" }, enemyGrowthExemptIds: ["dina"],
    }
    : campaign.pendingEvent.eventId === "kings_treasury"
      ? { number: campaign.completedBattles + 1, step: campaign.step, type: "event",
        title: "吉尔伽美什", location: "王之宝库", description: "击败吉尔伽美什。",
        enemies: ["gilgamesh"], enemyNames: { gilgamesh: "吉尔伽美什" }, enemyGrowthExemptIds: ["gilgamesh"] }
      : campaign.pendingEvent.eventId === "anteiku_2"
        ? { number: campaign.completedBattles + 1, step: campaign.step, type: "event",
          title: "铃屋什造", location: "封锁的安定区", description: "击败铃屋什造。",
          enemies: ["suzuya"], enemyNames: { suzuya: "铃屋什造" }, enemyGrowthExemptIds: ["suzuya"] }
      : campaign.pendingEvent.eventId === "anteiku_3"
        ? { number: campaign.completedBattles + 1, step: campaign.step, type: "event",
          title: "有马贵将", location: "安定区", description: "迎战白色死神。",
          enemies: ["arima"], enemyNames: { arima: "有马贵将" }, enemyGrowthExemptIds: ["arima"] }
      : campaign.pendingEvent.eventId === "giant_rock_2"
        ? { number: campaign.completedBattles + 1, step: campaign.step, type: "event",
          title: "六耳猕猴", location: "巨石之下", description: "击败模仿主角的六耳猕猴。",
          enemies: ["six_ear"], enemyNames: { six_ear: "六耳猕猴" }, enemyGrowthExemptIds: ["six_ear"] }
      : encounterFor(campaign, started.battleType, campaign.activeNode);
  campaign.currentBattle.id = `event:${campaign.activeNode.id}`;
  campaign.battleNumber = campaign.completedBattles + 1;
  campaign.consecutiveWithoutBattle = 0;
  campaign.status = "combat";
  campaign.combatLaunched = false;
  return { type: "battle", battle: campaign.currentBattle };
}

export function completeLocation(campaign) {
  if (!campaign || campaign.status !== "event" || !campaign.eventResolved) return null;
  campaign.consecutiveWithoutBattle += 1;
  completeActiveNode(campaign);
  return campaign.status;
}

export function getShopRouteOptions(campaign) {
  if (campaign?.status !== "shop" || campaign.activeNode?.id !== campaign.activeShop?.nodeId) return [];
  const byId = new Map(campaign.routeMap.nodes.map((node) => [node.id, node]));
  const next = campaign.activeNode.nextNodeIds.map((id) => byId.get(id)).filter(Boolean);
  return campaign.consecutiveWithoutBattle >= 2 ? next.filter((node) => ["battle", "elite", "demon", "shop"].includes(node.type)) : next;
}

export function claimAdEssence(campaign) {
  if (campaign?.status !== "shop" || !campaign.activeShop || campaign.adEssenceClaimed) return false;
  campaign.adEssenceClaimed = true;
  campaign.essence = (campaign.essence ?? 0) + 10;
  campaign.lastRadarRewards = [];
  applyRadarEssenceGrowth(campaign, 10);
  campaign.essenceHistory ??= [];
  campaign.essenceHistory.push({ sourceId: "rewarded_ad", amount: 10, stageId: campaign.stageId });
  return true;
}

export function leaveShop(campaign) {
  if (campaign?.status !== "shop" || campaign.activeNode?.id !== campaign.activeShop?.nodeId) return false;
  if (campaign.vipTrialTicket?.shopId === campaign.activeShop.nodeId) campaign.vipTrialTicket.used = true;
  campaign.activeShop.essenceAfter = campaign.essence;
  campaign.shopHistory ??= [];
  campaign.shopHistory.push(campaign.activeShop);
  campaign.activeShop = null;
  return completeActiveNode(campaign);
}

function buyShopItemImpl(campaign, index, recipientId, replaceId) {
  const result = buyShopItemInternal(campaign, index, recipientId, replaceId);
  if (result) applyRadarEssenceGrowth(campaign, 0);
  return result;
}
export { previewShopItem };

function stageOffer(campaign, state, key) {
  const offerId = `stage-transition:${key}`;
  return createStatUpgradeChoices(state, offerId, campaign.random, 1);
}

export function getStageTransitionChoices(campaign) {
  if (campaign?.status !== "stage_transition") return null;
  const flow = campaign.stageTransition;
  const partner = campaign.partyStates?.[flow.partnerId];
  if (flow.phase === "stage2_skill") {
    const characterId = campaign.partyIds[flow.memberIndex];
    const state = campaign.partyStates[characterId];
    return { phase: flow.phase, characterId, skillIds: getSkillTrainingChoices(state), canDecline: canDeclineNewSkill(state) };
  }
  if (flow.phase === "stage2_stat") {
    const characterId = campaign.partyIds[flow.memberIndex];
    const state = campaign.partyStates[characterId];
    return { phase: flow.phase, characterId, remaining: 3 - flow.statIndex,
      offer: createStatUpgradeChoices(state, `stage2-clear:${characterId}:stat-${flow.statIndex}`, campaign.random, 1) };
  }
  switch (flow.phase) {
    case "hero_skill":
      return { phase: flow.phase, remaining: flow.skillRemaining, passiveId: campaign.runCharacterState.passiveSkillId };
    case "hero_active_skill":
      return { phase: flow.phase, remaining: flow.heroActiveSkillRemaining ?? 1,
        skillIds: getSkillTrainingChoices(campaign.runCharacterState), canDecline: canDeclineNewSkill(campaign.runCharacterState) };
    case "hero_stat":
      return { phase: flow.phase, remaining: flow.statRemaining,
        offer: stageOffer(campaign, campaign.runCharacterState, `hero-stat-${3 - flow.statRemaining}`) };
    case "recruit":
      if (!flow.candidateIds.length) {
        const pool = STARTING_CHARACTERS.filter((character) => !character.recruitOnly).map((character) => character.id).filter((id) => !campaign.partyIds.includes(id));
        const random = createSeededRandom(`recruit:${campaign.routeMap.seed}`);
        while (pool.length && flow.candidateIds.length < 2) flow.candidateIds.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
      }
      return { phase: flow.phase, candidateIds: [...flow.candidateIds] };
    case "partner_skill":
      return { phase: flow.phase, partnerId: flow.partnerId, skillIds: [...(partner?.activeSkillPool ?? [])] };
    case "partner_stat":
      return { phase: flow.phase, partnerId: flow.partnerId, remaining: flow.partnerStatRemaining,
        offer: stageOffer(campaign, partner, `partner-stat-${5 - flow.partnerStatRemaining}`) };
    case "partner_upgrade":
      return { phase: flow.phase, partnerId: flow.partnerId, remaining: flow.partnerSkillRemaining,
        skillIds: getUpgradeableSkills(partner) };
    default: return { phase: flow.phase };
  }
}

export function advanceStageTransition(campaign, choiceId = null) {
  if (campaign?.status !== "stage_transition" || !campaign.stageTransition) return false;
  const flow = campaign.stageTransition;
  const phase = flow.phase;
  const partner = campaign.partyStates?.[flow.partnerId];
  if (phase === "stage2_skill") {
    const characterId = campaign.partyIds[flow.memberIndex];
    const state = campaign.partyStates[characterId];
    const choices = getSkillTrainingChoices(state);
    if (choices.length) {
      if (choiceId === "__skip_new_skill__" && canDeclineNewSkill(state)) { /* intentionally declined */ }
      else if (!choices.includes(choiceId)) return false;
      else {
        const sourceId = `stage2-clear-skill:${characterId}`;
        const trained = getUpgradeableSkills(state).length ? upgradeActiveSkill(state, choiceId, sourceId)
          : learnActiveSkill(state, choiceId, sourceId);
        if (!trained) return false;
      }
    } else if (choiceId != null) return false;
    flow.memberIndex += 1;
    if (flow.memberIndex >= campaign.partyIds.length) { flow.phase = "stage2_stat"; flow.memberIndex = 0; }
    return { previousPhase: phase, phase: flow.phase };
  }
  if (phase === "stage2_stat") {
    const characterId = campaign.partyIds[flow.memberIndex];
    if (!applyStatUpgrade(campaign.partyStates[characterId], `stage2-clear:${characterId}:stat-${flow.statIndex}`, choiceId)) return false;
    flow.statIndex += 1;
    if (flow.statIndex >= 3) { flow.statIndex = 0; flow.memberIndex += 1; }
    if (flow.memberIndex >= campaign.partyIds.length) flow.phase = "stage2_interlude";
    campaign.playerHp = campaign.runCharacterState.currentHp;
    campaign.playerMaxHp = campaign.runCharacterState.maxHp;
    return { previousPhase: phase, phase: flow.phase };
  }
  if (phase === "hero_skill") {
    if ((campaign.runCharacterState.passiveLevel ?? 1) < 2 &&
      !upgradePassiveSkill(campaign.runCharacterState, `stage1-boss:${campaign.playerId}`)) return false;
    flow.skillRemaining -= 1;
    if (flow.skillRemaining <= 0) flow.phase = "hero_active_skill";
  } else if (phase === "hero_active_skill") {
    const state = campaign.runCharacterState;
    const choices = getSkillTrainingChoices(state);
    if (choices.length) {
      if (choiceId === "__skip_new_skill__" && canDeclineNewSkill(state)) {
        // The player may decline a new skill when the learned skill is maxed.
      } else if (!choices.includes(choiceId)) return false;
      else {
        const sourceId = `stage1-clear-active:${campaign.playerId}`;
        const upgraded = getUpgradeableSkills(state).length
          ? upgradeActiveSkill(state, choiceId, sourceId) : learnActiveSkill(state, choiceId, sourceId);
        if (!upgraded) return false;
      }
    } else if (choiceId != null) return false;
    flow.heroActiveSkillRemaining = (flow.heroActiveSkillRemaining ?? 1) - 1;
    if (flow.heroActiveSkillRemaining <= 0) flow.phase = "hero_stat";
  } else if (phase === "hero_stat" || phase === "partner_stat") {
    const isPartner = phase === "partner_stat";
    const state = isPartner ? partner : campaign.runCharacterState;
    const remaining = isPartner ? flow.partnerStatRemaining : flow.statRemaining;
    if (!applyStatUpgrade(state, `stage-transition:${isPartner ? "partner-stat-" + (5 - remaining) : "hero-stat-" + (3 - remaining)}`, choiceId)) return false;
    if (isPartner) {
      flow.partnerStatRemaining -= 1;
      if (flow.partnerStatRemaining <= 0) flow.phase = "partner_upgrade";
    } else {
      flow.statRemaining -= 1;
      if (flow.statRemaining <= 0) flow.phase = campaign.partyIds.length >= partyCapacity(campaign) ? "interlude" : "recruit";
    }
  } else if (phase === "recruit") {
    const options = getStageTransitionChoices(campaign).candidateIds;
    if (!options.includes(choiceId) || campaign.partyIds.includes(choiceId) || campaign.partyIds.length >= partyCapacity(campaign)) return false;
    const template = STARTING_CHARACTERS.find((character) => character.id === choiceId);
    if (!template) return false;
    flow.partnerId = choiceId;
    campaign.partyIds.push(choiceId);
    campaign.partyStates[choiceId] = createRunCharacterState(template, null);
    flow.phase = "partner_skill";
  } else if (phase === "partner_skill") {
    if (!partner?.activeSkillPool.includes(choiceId) ||
      !learnActiveSkill(partner, choiceId, `stage2-partner:${flow.partnerId}`)) return false;
    flow.phase = "partner_stat";
  } else if (phase === "partner_upgrade") {
    const skills = getUpgradeableSkills(partner);
    if (skills.length && (!skills.includes(choiceId) ||
      !upgradeActiveSkill(partner, choiceId, `stage2-partner-upgrade-${1 - flow.partnerSkillRemaining}`))) return false;
    flow.partnerSkillRemaining -= 1;
    if (flow.partnerSkillRemaining <= 0) flow.phase = "interlude";
  } else return false;
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  return { previousPhase: phase, phase: flow.phase };
}

export function beginStageTwo(campaign) {
  if (campaign?.status !== "stage_transition" || campaign.stageTransition?.phase !== "interlude" ||
    campaign.partyIds.length < 2) return false;
  restorePartyHealthForStage(campaign, 2);
  campaign.stageId = 2;
  campaign.stage2AdventureCount = 0;
  campaign.eliteEncounterHistory = [];
  campaign.stageStep = 1;
  campaign.routeMap = generateRouteMap(`stage2:${campaign.routeMap.seed}`, { stageId: 2 });
  campaign.activeNode = null;
  campaign.currentBattle = null;
  campaign.pendingEvent = null;
  campaign.eventBattleSourceId = null;
  campaign.consecutiveWithoutBattle = 0;
  generateRouteOptions(campaign);
  return campaign.status;
}

export function beginStageThree(campaign) {
  if (campaign?.status !== "stage_transition" || campaign.stageTransition?.phase !== "stage2_interlude" ||
      campaign.stageId !== 2 || campaign.partyIds.length < 2) return false;
  restorePartyHealthForStage(campaign, 3);
  campaign.stageId = 3;
  campaign.stage3AdventureCount = 0;
  campaign.eliteEncounterHistory = [];
  campaign.chapter3Entered = true;
  campaign.stageStep = 1;
  campaign.routeMap = generateRouteMap(`stage3:${campaign.routeMap.seed}`, { stageId: 3 });
  campaign.activeNode = null;
  campaign.currentBattle = null;
  campaign.pendingEvent = null;
  campaign.eventBattleSourceId = null;
  campaign.consecutiveWithoutBattle = 0;
  generateRouteOptions(campaign);
  return campaign.status;
}

export function beginStageFour(campaign) {
  if (campaign?.status !== "stage_transition" || campaign.stageTransition?.phase !== "stage3_interlude" ||
      campaign.stageId !== 3 || campaign.stageFourEntered) return false;
  restorePartyHealthForStage(campaign, 4);
  campaign.stageId = 4;
  campaign.stageFourEntered = true;
  campaign.stageFourEncounterHistory = [];
  campaign.eliteEncounterHistory = [];
  campaign.stageStep = 1;
  campaign.routeMap = generateRouteMap(`stage4:${campaign.routeMap.seed}`, { stageId: 4 });
  if (campaign.localTestStoryFlow) {
    const byId = new Map(campaign.routeMap.nodes.map((node) => [node.id, node]));
    const first = byId.get("stage4-fork-1-right-1");
    const shop = byId.get("stage4-shop-1");
    const campfire = byId.get("stage4-join-1");
    if (!first || !shop || !campfire || !shop.nextNodeIds.includes(campfire.id))
      throw new Error("第四关本地测试路线配置失效");
    byId.get(campaign.routeMap.startNodeId).nextNodeIds = [first.id];
    first.type = "question";
    first.nextNodeIds = [shop.id];
    campfire.type = "campfire";
    campaign.hiddenBoss ??= {};
    Object.assign(campaign.hiddenBoss, { unlocked: true, storyShown: true, deferred: true,
      attempted: false, resolved: false, failed: false });
  }
  campaign.activeNode = null;
  campaign.currentBattle = null;
  campaign.pendingEvent = null;
  campaign.eventBattleSourceId = null;
  campaign.consecutiveWithoutBattle = 0;
  generateRouteOptions(campaign);
  return campaign.status;
}

export function restorePartyHealthForStage(campaign, nextStageId) {
  if (!campaign || !Number.isInteger(nextStageId) || nextStageId <= campaign.stageId ||
    campaign.lastFullHealStageId === nextStageId) return false;
  for (const characterId of campaign.partyIds ?? []) {
    const state = campaign.partyStates?.[characterId];
    if (state && !hasStoneMask(state)) state.currentHp = state.maxHp;
  }
  campaign.playerHp = campaign.partyStates?.[campaign.playerId]?.currentHp ?? campaign.playerHp;
  campaign.playerMaxHp = campaign.partyStates?.[campaign.playerId]?.maxHp ?? campaign.playerMaxHp;
  campaign.lastFullHealStageId = nextStageId;
  return true;
}

export function resolveTrialOffer(campaign, choiceId) {
  if (campaign?.stageId !== 3 || campaign.status !== "event" || campaign.pendingEvent?.eventId !== "trial_land" ||
      campaign.eventResolved || !["trial_accept", "trial_decline"].includes(choiceId)) return false;
  const accepted = choiceId === "trial_accept";
  campaign.trialOffered = true;
  campaign.trialAccepted = accepted;
  campaign.trialDeclined = !accepted;
  campaign.pendingEvent.status = "completed";
  campaign.pendingEvent.data.choiceId = choiceId;
  campaign.activeNode.resolutionResult = { choiceId };
  campaign.eventResolved = true;
  completeActiveNode(campaign);
  if (accepted) {
    campaign.trial = createTrialState(campaign.random);
    campaign.trial.entryHp = Object.fromEntries(campaign.partyIds.map((id) => [id, campaign.partyStates[id].currentHp]));
    campaign.status = "trial_intro";
  }
  return { accepted, status: campaign.status };
}

export function enterTrialMap(campaign) {
  if (campaign?.status !== "trial_intro" || campaign.trial?.status !== "active") return false;
  campaign.status = "trial_route";
  return true;
}

function assignTrialEncounter(campaign, taskId) {
  const trial = campaign.trial;
  trial.encounterByTask ??= {};
  trial.usedEncounterKinds ??= Object.values(trial.encounterByTask);
  if (trial.encounterByTask[taskId]) return trial.encounterByTask[taskId];
  const available = ["odin", "heracles", "ordinary"].filter((kind) => !trial.usedEncounterKinds.includes(kind));
  if (!available.length) throw new RangeError("No unused trial encounter remains");
  const kind = available[Math.min(available.length - 1,
    Math.floor(Math.max(0, Math.min(.999999999, campaign.random())) * available.length))];
  trial.encounterByTask[taskId] = kind;
  trial.usedEncounterKinds.push(kind);
  return kind;
}

function beginTrialBattle(campaign, taskId) {
  const trial = campaign.trial;
  if (trial?.status !== "active" || trial.currentTask !== taskId || campaign.trialBattle) return false;
  const encounterKind = assignTrialEncounter(campaign, taskId);
  let enemies;
  if (encounterKind !== "ordinary") enemies = [encounterKind];
  else {
    const front = pickTrialEnemies(["jogo", "hidan", "scorpion_lailai"], 1, trial.priorBattleEnemies, campaign.random);
    const back = pickTrialEnemies(["esdeath", "zhang_jiao", "nami"], 1, trial.priorBattleEnemies, campaign.random);
    enemies = [...front, ...back];
    trial.currentBattleEnemies = [...enemies];
    trial.priorBattleEnemies = [...enemies];
  }
  const title = enemies.map((id) => TRIAL_ENEMY_DATA[id]?.name ?? EVENT_ENEMY_DATA[id]?.name ?? id).join(" + ");
  const number = campaign.completedBattles + 1;
  campaign.trialBattle = { taskId, encounterKind, battleIndex: trial.battleIndex + 1, id: `trial:${trial.index}:${taskId}:${trial.battleIndex + 1}` };
  campaign.currentBattle = { id: campaign.trialBattle.id, number, step: campaign.step,
    type: encounterKind === "ordinary" ? "event" : "elite", title, location: "试炼之地", description: "完成诸神试炼。",
    enemies, enemyNames: Object.fromEntries(enemies.map((id) => [id, TRIAL_ENEMY_DATA[id]?.name ?? EVENT_ENEMY_DATA[id]?.name ?? id])),
    enemyGrowthExemptIds: [...enemies] };
  campaign.battleNumber = number;
  campaign.status = "combat";
  campaign.combatLaunched = false;
  return { type: "battle", battle: campaign.currentBattle };
}

export function chooseTrialNode(campaign, selectedTaskId = null) {
  if (campaign?.status !== "trial_route" || campaign.trial?.status !== "active") return false;
  const taskId = startTrialTask(campaign.trial, selectedTaskId);
  if (!taskId) return false;
  campaign.trial.battleIndex = 0;
  campaign.trial.priorBattleEnemies = [];
  if (taskId === "will") {
    campaign.status = "trial_event";
    return { type: "event", taskId };
  }
  return beginTrialBattle(campaign, taskId);
}

export function resolveTrialWill(campaign, choiceId) {
  if (campaign?.status !== "trial_event" || campaign.trial?.currentTask !== "will" ||
      !["will_accept", "will_leave"].includes(choiceId)) return false;
  if (choiceId === "will_leave") {
    const result = completeTrialTask(campaign.trial, "will", "declined");
    campaign.status = result.status === "active" ? "trial_route" : "trial_result";
    return { ...result, declined: true };
  }
  const encounterKind = assignTrialEncounter(campaign, "will");
  for (const id of campaign.partyIds) {
    const state = campaign.partyStates[id];
    if (state.divinePunishment?.battlesLeft > 0) continue;
    const reduction = Math.min(state.maxHp - 1, Math.floor(state.maxHp * TRIAL_RULES.divinePunishmentHpFraction));
    state.maxHp -= reduction;
    state.currentHp = Math.min(state.currentHp, state.maxHp);
    state.divinePunishment = { reduction, battlesLeft: encounterKind === "ordinary" ? 3 : 1 };
  }
  campaign.trial.divinePunishmentBattlesLeft = encounterKind === "ordinary" ? 3 : 1;
  campaign.playerHp = campaign.runCharacterState.currentHp;
  campaign.playerMaxHp = campaign.runCharacterState.maxHp;
  return beginTrialBattle(campaign, "will");
}

function advanceDivinePunishment(campaign) {
  for (const id of campaign.partyIds) {
    const state = campaign.partyStates[id];
    const effect = state?.divinePunishment;
    if (!effect || effect.battlesLeft <= 0) continue;
    effect.battlesLeft -= 1;
    if (effect.battlesLeft === 0) {
      state.maxHp += effect.reduction;
      state.divinePunishment = null;
    }
  }
  campaign.trial.divinePunishmentBattlesLeft = campaign.runCharacterState.divinePunishment?.battlesLeft ?? 0;
}

function applyTrialBattleRecovery(campaign, outcome) {
  for (const id of campaign.partyIds) {
    const state = campaign.partyStates[id];
    if (!state) continue;
    const before = state.currentHp;
    const halfHp = Math.ceil(state.maxHp * .5);
    state.currentHp = outcome === "defeat" ? halfHp : Math.max(before, halfHp);
    if (state.currentHp > before) campaign.lastBattleRecovery.push({ characterId: id,
      kind: outcome === "defeat" ? "trial_failure_heal" : "trial_half_heal",
      restored: state.currentHp - before, currentHp: state.currentHp });
  }
}

export function settleTrialBattle(campaign, outcome) {
  if (campaign?.trial?.status !== "active" || !campaign.trialBattle || !["victory", "defeat"].includes(outcome)) return false;
  const { taskId, encounterKind } = campaign.trialBattle;
  campaign.trialBattle = null;
  campaign.currentBattle = null;
  if (outcome === "defeat") {
    const result = completeTrialTask(campaign.trial, taskId, "failed");
    if (!result) return false;
    // This challenge ends on defeat; remove its battle-scoped HP limit before recovery.
    for (const id of campaign.partyIds) {
      const state = campaign.partyStates[id];
      if (state?.divinePunishment?.battlesLeft > 0) {
        state.maxHp += state.divinePunishment.reduction;
        state.divinePunishment = null;
      }
    }
    campaign.trial.divinePunishmentBattlesLeft = 0;
    if (result.failedCount >= 2) {
      campaign.status = "defeat";
      return { status: campaign.status, trialOutcome: "failed", failedCount: result.failedCount };
    }
    campaign.status = result.status === "failed" ? "trial_result" : "trial_route";
    return { status: campaign.status, trialOutcome: result.status === "failed" ? "incomplete" : "retry",
      failedCount: result.failedCount, completedCount: result.completedCount };
  }
  campaign.completedBattles += 1;
  if (encounterKind === "ordinary") {
    campaign.trial.battleIndex += 1;
    if (campaign.trial.battleIndex < 3)
      return { status: "trial_next_battle", trialOutcome: "active", next: beginTrialBattle(campaign, taskId) };
  } else campaign.trial.battleIndex += 1;
  if (taskId === "will") {
    for (const id of campaign.partyIds) {
      const state = campaign.partyStates[id];
      if (state?.divinePunishment?.battlesLeft > 0) {
        state.maxHp += state.divinePunishment.reduction;
        state.divinePunishment = null;
      }
    }
    campaign.trial.divinePunishmentBattlesLeft = 0;
  }
  const result = completeTrialTask(campaign.trial, taskId);
  if (result.status === "completed") {
    campaign.trialCompleted = true;
    campaign.evolutionPending = true;
    campaign.status = "trial_result";
  } else campaign.status = "trial_route";
  return { status: campaign.status, trialOutcome: result.status, completedCount: result.completedCount };
}

export function finishTrialResult(campaign) {
  if (campaign?.status !== "trial_result" || !["completed", "failed"].includes(campaign.trial?.status)) return false;
  if (campaign.trial.status === "completed") return evolveTrialParty(campaign);
  campaign.status = "route";
  return true;
}

export function restartCampaign(random = Math.random) { return createCampaign(random); }

export const CAMPAIGN_ROUTE_LENGTH = ROUTE_LENGTH;

export const applyRadarEssenceGrowth = withTreasureCopies(applyRadarEssenceGrowthImpl);
export const claimDragonRadarOffer = withTreasureCopies(claimDragonRadarOfferImpl);
export const claimFateReward = withTreasureCopies(claimFateRewardImpl);
export const claimCampaignEliteDrop = withTreasureCopies(claimCampaignEliteDropImpl);
export const claimCampaignTreasure = withTreasureCopies(claimCampaignTreasureImpl);
export const claimCampaignSpecialReward = withTreasureCopies(claimCampaignSpecialRewardImpl);
export const claimCampaignQuinque = withTreasureCopies(claimCampaignQuinqueImpl);
export const claimStageTwoGiantRecipient = withTreasureCopies(claimStageTwoGiantRecipientImpl);
export const claimCampaignReward = withTreasureCopies(claimCampaignRewardImpl);
export const resolveCampaignEvent = withTreasureCopies(resolveCampaignEventImpl);
export const claimMakimaTreasureReward = withTreasureCopies(claimMakimaTreasureRewardImpl);
export const buyShopItem = withTreasureCopies(buyShopItemImpl);
