import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { applyRadarEssenceGrowth, createCampaign, finishPartyReplacement, prepareBattle, selectStartingCharacter, startCampaign, buyShopItem } from './campaign.js';
import { executeAttack, initializeBattle, isBattleOver, simulateBattle } from './battle.js';
import { STARTING_CHARACTERS } from './characters.js';
import { createRunCharacterState } from './progression.js';
import { GUN_DEVIL, YORU } from './hiddenBoss.js';
import { SKILL_DATA, TREASURE_DATA } from './skills.js';
import { activateVipCard, refreshShopPrices } from './shop.js';

function campaignFixture(random = () => .1) {
  const campaign = createCampaign(random, { seed: 28 });
  startCampaign(campaign);
  campaign.candidateIds = ['naruto'];
  selectStartingCharacter(campaign, 'naruto', STARTING_CHARACTERS.find((unit) => unit.id === 'naruto').activeSkills[0]);
  return campaign;
}

test('radar grants once on acquisition and draws without replacement within an essence batch', () => {
  const campaign = campaignFixture(() => 0);
  const owner = campaign.runCharacterState;
  owner.permanentEffects.push({ id: 'dragon_radar', sourceId: 'radar-test', essenceProgress: 0 });
  const initial = applyRadarEssenceGrowth(campaign, 0);
  assert.equal(initial.length, 1);
  assert.equal(owner.permanentEffects.filter((effect) => effect.id !== 'dragon_radar').length, 1);
  assert.equal(applyRadarEssenceGrowth(campaign, 0).length, 0);
  const batch = applyRadarEssenceGrowth(campaign, 100);
  assert.equal(batch.length, 5);
  assert.equal(new Set(batch.slice(0, 4).map((reward) => reward.treasureId)).size, 4);
  assert.equal(owner.permanentEffects.find((effect) => effect.id === 'dragon_radar').essenceProgress, 0);
  assert.equal(applyRadarEssenceGrowth(campaign, 0).length, 0);
  owner.permanentEffects.push({ id: 'dragon_radar', sourceId: 'second-radar', essenceProgress: 0 });
  assert.equal(applyRadarEssenceGrowth(campaign, 0).length, 0);
});

test('a full party can decline recruitment without changing the roster or reserve', () => {
  const campaign = campaignFixture();
  for (const id of ['eren', 'tang']) {
    campaign.partyIds.push(id);
    campaign.partyStates[id] = createRunCharacterState(STARTING_CHARACTERS.find((unit) => unit.id === id));
  }
  const before = [...campaign.partyIds];
  campaign.pendingRecruitment = { characterId: 'gun-devil-ally', sourceId: 'test', resumeStatus: 'event' };
  campaign.status = 'party_replacement';
  assert.equal(finishPartyReplacement(campaign, '__keep_party__'), 'event');
  assert.deepEqual(campaign.partyIds, before);
  assert.equal(campaign.partyStates['gun-devil-ally'], undefined);
  assert.deepEqual(campaign.reservePartyIds ?? [], []);
});

test('Naruto shields the low-health third formal teammate', () => {
  const state = initializeBattle([
    { id: 'naruto', team: 'ally', row: 'front', hp: 2000, atk: 400, def: 0, spd: 100,
      passiveSkillId: 'naruto-nine-tails-bond', critChance: 0 },
    { id: 'eren', team: 'ally', row: 'front', hp: 1000, atk: 0, def: 0, spd: 1 },
    { id: 'tang', team: 'ally', row: 'back', hp: 1000, currentHp: 400, atk: 0, def: 0, spd: 1 },
    { id: 'foe', team: 'enemy', row: 'front', hp: 5000, atk: 0, def: 0, spd: 1 },
  ]);
  state.round = 1;
  const hit = executeAttack(state, state.characters[0], state.characters[3], () => .99);
  assert.ok(hit.actualDamage > 0);
  assert.deepEqual(state.characters[0].nineTailsTriggeredIds, ['tang']);
  assert.ok(state.characters[2].shieldHp > 0);
  assert.equal(state.characters[1].shieldHp, 0);
});

test('White Spirit shield keeps its remainder into the next combat round', () => {
  const result = simulateBattle([
    { id: 'hero', team: 'ally', row: 'front', hp: 1000, atk: 250, def: 50, spd: 1,
      critChance: 0, whiteSpiritBlessing: true },
    { id: 'foe', team: 'enemy', row: 'front', hp: 2000, atk: 80, def: 0, spd: 2,
      critChance: 0 },
  ], () => .99);
  const hits = result.events.filter((event) => event.type === 'attack' && event.attackerId === 'foe');
  assert.ok(hits.length >= 2);
  assert.equal(hits[0].targetShield, 100 - hits[0].shieldAbsorbed);
  assert.ok(hits[0].targetShield > 0);
  assert.equal(hits[1].round, hits[0].round + 1);
  assert.equal(hits[1].shieldAbsorbed, hits[0].targetShield);
  assert.equal(hits[1].targetShield, 0);
});

test('stage-four swamp giant heals only when its poison crosses five stacks', () => {
  const skill = { ...SKILL_DATA['swamp-poison-flask'], ...SKILL_DATA['swamp-poison-flask'].levels[1],
    chance: 1, stacks: 5, level: 1 };
  const result = simulateBattle([
    { id: 'hero', team: 'ally', row: 'front', hp: 1000, atk: 0, def: 0, spd: 1, critChance: 0 },
    { id: 'swamp-giant', team: 'enemy', row: 'front', hp: 3200, currentHp: 1000,
      atk: 290, def: 170, spd: 120, stageFourVariant: true, skills: [skill], skill,
      critChance: 0 },
  ], () => .1);
  const heal = result.events.find((event) => event.type === 'stage4-swamp-heal');
  assert.equal(heal?.round, 1);
  assert.equal(heal?.amount, 640);
  assert.ok(result.events.some((event) => event.type === 'trial-dot' && event.name === '中毒'));
});

test('Darkness Devil uses day/night attack values and equal bleed stacks', () => {
  const skill = { ...SKILL_DATA['darkness-sever'], ...SKILL_DATA['darkness-sever'].levels[1],
    chance: 1, level: 1 };
  const bleedResult = simulateBattle([
    { id: 'hero', team: 'ally', row: 'front', hp: 100000, atk: 200, def: 500, spd: 1,
      critChance: 0, whiteSpiritBlessing: true },
    { id: 'partner', team: 'ally', row: 'back', hp: 100000, atk: 0, def: 500, spd: 1,
      critChance: 0 },
    { id: 'darkness-devil', team: 'enemy', row: 'back', hp: 10000, atk: 999, def: 0,
      spd: 2, skills: [skill], skill, critChance: 0 },
  ], () => .1);
  const phases = bleedResult.events.filter((event) => event.type === 'darkness-phase');
  assert.deepEqual(phases.slice(0, 2).map((event) => [event.round, event.atk]),
    [[1, 749], [5, 1498]]);
  const firstBleeds = bleedResult.events.filter((event) => event.type === 'attack' &&
    event.attackerId === 'darkness-devil' && event.round === 1);
  assert.deepEqual(firstBleeds.map((event) => event.bleedStacksApplied), [3, 3]);
});

test('hidden challenge panels scale once by stage and Yoru transforms at the same stage scale', () => {
  const campaign = campaignFixture();
  campaign.stageId = 3;
  campaign.status = 'combat';
  campaign.currentBattle = { id: 'arima-test', type: 'event', hiddenArima: true, enemies: ['arima'], enemyGrowthExemptIds: ['arima'] };
  assert.equal(prepareBattle(campaign).roster.find((unit) => unit.id === 'arima').maxHp, 4560);
  campaign.combatLaunched = false;
  campaign.stageId = 4;
  campaign.currentBattle = { id: 'gun-test', type: 'boss', hiddenBoss: true, enemies: [GUN_DEVIL.id] };
  const prepared = prepareBattle(campaign);
  const gun = prepared.roster.find((unit) => unit.id === GUN_DEVIL.id);
  assert.equal(gun.maxHp, Math.floor(GUN_DEVIL.hp * 1.2));
  const battle = initializeBattle(prepared.roster);
  const enemy = battle.characters.find((unit) => unit.id === GUN_DEVIL.id);
  enemy.currentHp = 0;
  enemy.alive = false;
  assert.equal(isBattleOver(battle), null);
  const yoru = battle.characters.find((unit) => unit.id === YORU.id);
  assert.ok(yoru);
  assert.equal(yoru.entryPanelStats.maxHp, Math.floor(YORU.hp * 1.2));
});

test('Night Guy transformation keeps the fourth-stage scale on its base bonus', () => {
  const campaign = campaignFixture();
  campaign.stageId = 4;
  campaign.status = 'combat';
  campaign.currentBattle = { id: 'guy-test', type: 'event', hiddenGuy: true,
    enemies: ['might-guy'], enemyBaseStats: { 'might-guy': { hp: 3000, atk: 320, def: 140, spd: 300 } } };
  const prepared = prepareBattle(campaign);
  const guy = prepared.roster.find((unit) => unit.id === 'might-guy');
  assert.deepEqual([guy.maxHp, guy.atk, guy.def, guy.spd], [4500, 480, 210, 450]);
  const state = initializeBattle(prepared.roster);
  const attacker = state.characters.find((unit) => unit.id === campaign.playerId);
  const target = state.characters.find((unit) => unit.id === 'might-guy');
  attacker.atk = 10000;
  attacker.unavoidableAttack = true;
  state.round = 1;
  executeAttack(state, attacker, target, () => .99);
  assert.equal(target.nightGuyActive, true);
  assert.deepEqual([target.maxHp, target.atk, target.def], [5250, 1380, 360]);
});

test('VIP prices, new art, and combat skill numbers use the revised values', () => {
  assert.equal(SKILL_DATA['yoru-gun-summon'].levels[1].ignoreDefenseFraction, .5);
  assert.ok(existsSync(TREASURE_DATA.mystery_card.image));
  const campaign = campaignFixture();
  campaign.status = 'shop';
  campaign.activeNode = { id: 'shop-test' };
  campaign.activeShop = { nodeId: 'shop-test', slots: [{ index: 0, categoryId: 'legendary', itemId: 'dragon_radar', available: true, purchased: false }], purchases: [] };
  campaign.essence = 100;
  activateVipCard(campaign, 'vip_card');
  assert.equal(campaign.shopDiscount.multiplier, .7);
  campaign.shopDiscount.multiplier = .8;
  refreshShopPrices(campaign);
  assert.equal(campaign.shopDiscount.multiplier, .7);
  activateVipCard(campaign, 'premium_vip_card');
  assert.equal(campaign.shopDiscount.multiplier, .5);
  assert.ok(buyShopItem(campaign, 0, campaign.playerId));
  assert.equal(campaign.lastRadarRewards.length, 1);
});
