import test from "node:test";
import assert from "node:assert/strict";
import { ANCIENT_UNITS, MAHORAGA_ALLY } from "./ancientChallenges.js";
import { executeAttack, initializeBattle, isBattleOver, simulateBattle, triggeredSkill } from "./battle.js";
import { beginAncientChallenge, beginStageThree, buyShopItem, canStartAncientChallenge, claimGiantHomeReward,
  completeSettlement, createCampaign, finishBattle, prepareBattle, resolveStageTwoCampfire } from "./campaign.js";
import { STARTING_CHARACTERS } from "./characters.js";
import { partyCapacity, recruitPartyMember } from "./partyRecruitment.js";
import { createRunCharacterState } from "./progression.js";
import { activateVipCard } from "./shop.js";
import { grantSealedLimb } from "./sealedCard.js";
import { SKILL_DATA } from "./skills.js";

const member = (id) => createRunCharacterState(STARTING_CHARACTERS.find((unit) => unit.id === id));
const fighter = (id, team, overrides = {}) => ({ id, team, row: "front", hp: 3000, atk: 200, spd: 40,
  def: 0, critChance: 0, unavoidableAttack: true, ...overrides });
const records = (id, count) => Array.from({ length: count }, () => ({ id }));

function campaignFixture() {
  const campaign = createCampaign(() => .99, { seed: 13 });
  const hero = member("naruto");
  Object.assign(campaign, { status: "event", activeEventType: "campfire", activeNode: { id: "fire", type: "campfire" },
    playerId: "naruto", runCharacterState: hero, partyIds: ["naruto"], partyStates: { naruto: hero }, stageId: 3 });
  return campaign;
}

function shopFixture(campaign, categoryId, itemId) {
  Object.assign(campaign, { status: "shop", activeNode: { id: "shop" }, essence: 200,
    activeShop: { nodeId: "shop", slots: [{ categoryId, itemId, available: true, purchased: false }], purchases: [] } });
}

test("hidden challenges unlock from items or sea and defeat restores the prechallenge party", () => {
  const campaign = campaignFixture();
  assert.equal(canStartAncientChallenge(campaign, "ymir"), false);
  campaign.runCharacterState.eventSeries.sea = { chapter1Completed: true, rewards: [{ stat: "atk", amount: 20 }] };
  assert.equal(canStartAncientChallenge(campaign, "ymir"), true);
  campaign.runCharacterState.permanentEffects.push(...records("sukuna_finger", 4));
  assert.equal(canStartAncientChallenge(campaign, "sukuna"), true);
  campaign.runCharacterState.currentHp = 400;
  assert.equal(beginAncientChallenge(campaign, "sukuna"), true);
  const prepared = prepareBattle(campaign);
  assert.equal(prepared.roster[0].currentHp, prepared.roster[0].maxHp);
  assert.deepEqual([prepared.roster[1].maxHp, prepared.roster[1].atk], [8800, 781]);
  assert.equal(finishBattle(campaign, "defeat", 0).next, "challenge_failed");
  assert.equal(campaign.runCharacterState.currentHp, 400);
  assert.equal(canStartAncientChallenge(campaign, "sukuna"), false);
  assert.equal(campaign.eventResolved, false);
});

test("both ancient victories award 15 essence and their own recruitment or skill book", () => {
  for (const [id, treasure] of [["ymir", "giant_spinal_fluid"], ["sukuna", "sukuna_finger"]]) {
    const campaign = campaignFixture();
    campaign.runCharacterState.permanentEffects.push(...records(treasure, 4));
    assert.ok(beginAncientChallenge(campaign, id));
    prepareBattle(campaign);
    assert.equal(finishBattle(campaign, "victory", campaign.runCharacterState.maxHp).next, "ancient_win");
    assert.equal(campaign.essence, 15);
    if (id === "ymir") {
      assert.equal(completeSettlement(campaign), null);
      assert.ok(claimGiantHomeReward(campaign, "naruto"));
      assert.ok(campaign.runCharacterState.extraPassiveSkillIds.includes("giant-home"));
    }
    assert.equal(completeSettlement(campaign), "event");
    if (id === "sukuna") assert.ok(campaign.partyIds.includes("mahoraga-ally"));
  }
});

test("Ymir transforms at full HP and fills the remaining titan slots without overflow", () => {
  const sweep = { id: "test-sweep", chance: 1, multiplier: 1, effectType: "damage", targetRule: "all_living" };
  const result = simulateBattle([
    fighter("hero", "ally", { hp: 50000, atk: 600, spd: 100, skills: [sweep] }),
    { ...ANCIENT_UNITS.ymir, challengeFluidCount: 4, unavoidableAttack: true },
  ], () => .99, { playerId: "hero" });
  const summons = result.events.filter((event) => event.type === "summon");
  const form = result.events.find((event) => event.type === "ancient-form");
  const beforeForm = result.events.slice(0, result.events.indexOf(form));
  assert.deepEqual(beforeForm.filter((event) => event.type === "summon"), [summons[0]]);
  assert.deepEqual([summons[0].round, summons[0].character.def], [1, 187]);
  assert.deepEqual([form?.character.currentHp, form?.character.maxHp], [6800, 6800]);
  assert.equal(form.character.row, "back");
  const transition = result.events.slice(result.events.indexOf(form) + 1).filter((event) => event.round === form.round);
  const newTitans = transition.filter((event) => event.type === "summon");
  assert.deepEqual(newTitans.map((event) => event.character.def), [187, 187]);
  for (const { character } of newTitans) {
    const firstStep = result.events.find((event) => event.type === "ancient-advance" && event.attackerId === character.id);
    assert.deepEqual([firstStep.round, firstStep.age], [form.round + 1, 1]);
  }
  assert.ok(!transition.some((event) => event.label === "地鸣溢出"));
  assert.ok(result.events.at(-1).round > form.round);
  assert.ok(result.events.some((event) => event.type === "ancient-leave"));
  const grabs = result.events.filter((event) => event.type === "ancient-grab");
  const resolution = result.events.find((event) => event.label === "始祖处决" || event.label === "处决中断");
  assert.ok(grabs.length && resolution);
  assert.equal(resolution.round, grabs[0].round + 4);
});

test("Ymir phase one summons one titan at a time and each titan takes six turns to stomp", () => {
  const result = simulateBattle([
    fighter("hero", "ally", { hp: 35000, atk: 1, spd: 100 }),
    { ...ANCIENT_UNITS.ymir, unavoidableAttack: true },
  ], () => .99, { playerId: "hero" });
  const summons = result.events.filter((event) => event.type === "summon");
  assert.deepEqual(summons.slice(0, 3).map((event) => [event.round, event.character.def]), [[1, 260], [5, 260], [9, 260]]);
  for (const summon of summons.slice(0, 2)) {
    const titanEvents = result.events.filter((event) => event.attackerId === summon.character.id);
    assert.deepEqual(titanEvents.filter((event) => event.type === "ancient-advance").map((event) => event.age), [1, 2, 3, 4, 5, 6]);
    const stomp = titanEvents.find((event) => event.label === "践踏");
    assert.equal(stomp?.round, summon.round + 5);
    assert.equal(stomp.hits[0].actualDamage, 1000);
    assert.equal(titanEvents.find((event) => event.type === "ancient-leave").round, stomp.round);
  }
});

test("periodic titan overflow damages opponents only", () => {
  const titans = [1, 2, 3].map((index) => ({
    ...ANCIENT_UNITS["rumbling-titan"], id: "preexisting-titan-" + index,
    summonerId: "ymir", rumblingTitan: true, ancientSpawnRound: 4,
  }));
  const result = simulateBattle([
    fighter("hero", "ally", { hp: 25000, atk: 100, spd: 700 }),
    { ...ANCIENT_UNITS["founder-ymir"], id: "ymir", founderActive: true, ancientOpened: true, ancientPhaseRound: 1 },
    ...titans,
  ], () => .99, { playerId: "hero" });
  const overflow = result.events.filter((event) => event.round === 5 && event.label === "地鸣溢出");
  assert.equal(overflow.length, 2);
  assert.equal(result.events.find((event) => event.rumblingStarted), overflow[0]);
  assert.equal(result.events.filter((event) => event.rumblingStarted).length, 1);
  for (const event of overflow) assert.deepEqual(event.hits.map((hit) => [hit.targetId, hit.actualDamage]), [["hero", 2000]]);
});

test("four hits interrupt Founder Ymir's execution and she grabs again the following round", () => {
  const sweep = { id: "test-sweep", chance: 1, multiplier: 1, effectType: "damage", targetRule: "all_living" };
  const result = simulateBattle([
    fighter("hero", "ally", { hp: 50000, atk: 300, skills: [sweep] }),
    fighter("partner", "ally", { hp: 50000, atk: 300, skills: [sweep] }),
    { ...ANCIENT_UNITS["founder-ymir"], id: "ymir", founderActive: true, ancientOpened: true, ancientPhaseRound: 1 },
  ], () => .99, { playerId: "hero" });
  const grabs = result.events.filter((event) => event.type === "ancient-grab");
  const interrupted = result.events.find((event) => event.label === "处决中断");
  assert.deepEqual(grabs.slice(0, 2).map((event) => event.round), [1, 6]);
  assert.equal(interrupted?.round, 5);
  assert.equal(interrupted.hits[0].targetId, "partner");
  assert.equal(interrupted.hits[0].targetDied, false);
});

test("Giant Home restores HP once and replaces active attacks with its fifth-round stomp", () => {
  const burst = { id: "first-hit", chance: .1, multiplier: 50, effectType: "damage" };
  let first = true;
  const result = simulateBattle([
    fighter("hero", "ally", { hp: 200, atk: 500, spd: 10, extraPassiveSkillIds: ["giant-home"] }),
    fighter("enemy", "enemy", { hp: 500, atk: 10, spd: 100, skills: [burst] }),
  ], () => { if (!first) return .99; first = false; return 0; }, { playerId: "hero" });
  const forms = result.events.filter((event) => event.type === "ancient-form");
  const stomp = result.events.find((event) => event.label === "践踏");
  assert.equal(forms.length, 1);
  assert.equal(forms[0].character.currentHp, 200);
  assert.equal(stomp?.round, 6);
  assert.equal(stomp.hits[0].actualDamage, 500);
  assert.ok(!result.events.some((event) => event.type === "attack" && event.attackerId === "hero"));
});

test("Sukuna handles both thresholds from one hit, blocks damage, and uses true damage in the domain", () => {
  const skill = { ...SKILL_DATA["sukuna-open"], ...SKILL_DATA["sukuna-open"].levels[1] };
  const battle = initializeBattle([fighter("gojo", "ally", { atk: 5000, hp: 10000, def: 1000, spd: 500 }),
    { ...ANCIENT_UNITS.sukuna, hp: 4000, def: 100, unavoidableAttack: true, skill, skills: [skill] }]);
  battle.round = 1;
  const [gojo, sukuna] = battle.characters;
  gojo.atk = 2200;
  assert.equal(executeAttack(battle, gojo, sukuna, () => .99).actualDamage, 2200);
  assert.equal(isBattleOver(battle), null);
  assert.ok(battle.characters.some((unit) => unit.id === "mahoraga"));
  assert.equal(executeAttack(battle, gojo, sukuna, () => .99).actualDamage, 0);
  const slash = executeAttack(battle, sukuna, gojo, () => .99, { skill });
  assert.equal(sukuna.atk, 1288);
  assert.equal(slash.actualDamage, 1545);
  assert.equal(slash.trueDamage, true);
  assert.equal(slash.burnStacksApplied, 3);
  assert.equal(sukuna.row, "back");
  assert.equal(triggeredSkill(sukuna, () => .699)?.id, "sukuna-open");
  assert.equal(triggeredSkill(sukuna, () => .7), null);
  const normal = executeAttack(battle, sukuna, gojo, () => .99);
  assert.equal(normal.attackType, "melee");
  assert.equal(normal.actualDamage, 152);
  assert.equal(slash.attackType, "ranged");
  battle.round = 3;
  assert.ok(executeAttack(battle, gojo, sukuna, () => .99).actualDamage > 0);
});

test("Sukuna's domain deals defense-independent damage and boosts it only on already debuffed targets", () => {
  const skill = { ...SKILL_DATA["sukuna-open"], ...SKILL_DATA["sukuna-open"].levels[1], chance: 1 };
  const result = simulateBattle([
    fighter("hero", "ally", { hp: 50000, atk: 620, def: 0, spd: 100 }),
    fighter("partner", "ally", { hp: 50000, atk: 0, def: 1000, spd: 90 }),
    { ...ANCIENT_UNITS.sukuna, hp: 4000, atk: 100, def: 0, spd: 20, unavoidableAttack: true, skills: [skill] },
  ], () => .99, { playerId: "hero" });
  const phases = result.events.filter((event) => event.type === "ancient-domain");
  assert.deepEqual(phases.map((event) => [event.round, event.active, event.effectiveAtk]), [[2, true, 500], [4, false, 100]]);
  const slashes = result.events.filter((event) => event.skillId === "sukuna-open");
  for (const round of [2, 3]) {
    const hits = slashes.filter((event) => event.round === round);
    assert.deepEqual(hits.map((event) => event.targetId), ["hero", "partner"]);
    assert.ok(hits.every((event) => event.sukunaDomainAttack && event.trueDamage));
    assert.deepEqual(hits.map((event) => event.actualDamage), round === 2 ? [600, 780] : [780, 780]);
  }
  for (const round of [1, 4]) {
    const [hit] = slashes.filter((event) => event.round === round);
    assert.equal(hit.targetId, "partner");
    assert.ok(!hit.sukunaDomainAttack && hit.actualDamage < 120);
  }
});

test("only Sukuna in his domain heals for the actual bleed damage taken by his opponents", () => {
  const result = simulateBattle([
    fighter("hero", "ally", { hp: 10000, atk: 620, spd: 100, bleedStacks: 1 }),
    fighter("enemy-partner", "enemy", { hp: 5000, atk: 1, row: "back", bleedStacks: 2 }),
    { ...ANCIENT_UNITS.sukuna, hp: 4000, atk: 1, def: 0, spd: 20, unavoidableAttack: true },
  ], () => .99, { playerId: "hero" });
  const ticks = result.events.filter((event) => event.type === "trial-dot" && event.name === "流血");
  const heroTicks = ticks.filter((event) => event.targetId === "hero").slice(0, 4);
  assert.deepEqual(heroTicks.map((event) => [event.round, event.damage]), [[1, 100], [2, 100], [3, 100], [4, 100]]);
  assert.deepEqual(heroTicks.map((event) => event.bleedHeals.map(({ sourceId, healed, domainDrain }) =>
    [sourceId, healed, domainDrain])), [[], [["sukuna", 100, true]], [["sukuna", 100, true]], []]);
  assert.ok(ticks.some((event) => event.targetId === "enemy-partner" && event.round === 2));
  assert.ok(ticks.filter((event) => event.targetId === "enemy-partner").every((event) => !event.bleedHeals.length));
});

test("Gojo can execute Sukuna while the latter is immune to ordinary damage", () => {
  const result = simulateBattle([
    fighter("gojo", "ally", { atk: 1840, hp: 9000, spd: 500, gojoDomainUntilRound: 5 }),
    { ...ANCIENT_UNITS.sukuna, hp: 4000, def: 0, atk: 10 },
  ], () => .99, { playerId: "gojo" });
  const domain = result.events.find((event) => event.type === "ancient-domain" && event.active);
  const execution = result.events.find((event) => event.type === "gojo-domain-execute" && event.targetId === "sukuna");
  assert.ok(domain && execution);
  assert.equal(domain.round, execution.round);
});

test("poison expires separately for each application and still ticks for three rounds", () => {
  const skill = { ...SKILL_DATA["swamp-poison-flask"], ...SKILL_DATA["swamp-poison-flask"].levels[1], chance: 1 };
  const result = simulateBattle([
    fighter("hero", "ally", { atk: 400, hp: 12000, spd: 100 }),
    fighter("swamp-giant", "enemy", { atk: 1, hp: 4000, spd: 10, skills: [skill] }),
  ], () => .99);
  const ticks = result.events.filter((event) => event.type === "trial-dot" && event.name === "中毒");
  assert.deepEqual(ticks.slice(0, 4).map((event) => event.stacks), [1, 2, 3, 3]);
  assert.deepEqual(ticks.slice(0, 3).map((event) => event.damage), [120, 240, 360]);
  assert.ok(result.events.some((event) => event.type === "timed-stack-expire" && event.effect === "poison" && event.round === 4));
});

test("Mahoraga's attack is shared with its allies, respects DEF, and battle-only growth falls away", () => {
  const battle = initializeBattle([
    fighter("hero", "ally", { hp: 5000, def: 100 }),
    { ...MAHORAGA_ALLY, hp: 4000, def: 0 },
    fighter("foe", "enemy", { hp: 5000, atk: 1700, def: 100 }),
  ]);
  const [hero, ally, foe] = battle.characters;
  battle.round = 1;
  assert.equal(executeAttack(battle, foe, ally, () => .99).actualDamage, 1700);
  assert.equal(isBattleOver(battle), null);
  assert.equal(ally.def, 30);
  assert.equal(ally.maxHp, 4300);
  assert.equal(ally.mahoragaDamage, 200);
  assert.deepEqual([hero.currentHp, foe.currentHp], [4606, 4606]);
  const campaign = campaignFixture();
  assert.ok(recruitPartyMember(campaign, "mahoraga-ally", "test"));
  const memberState = campaign.partyStates["mahoraga-ally"];
  memberState.currentHp = 100;
  Object.assign(campaign, { status: "combat", stageStep: 1, currentBattle: { id: "growth", type: "normal", enemies: ["guard"] } });
  assert.equal(prepareBattle(campaign).roster.find((unit) => unit.id === "mahoraga-ally").currentHp, 1200);
  finishBattle(campaign, "victory", campaign.runCharacterState.maxHp);
  assert.deepEqual([memberState.maxHp, memberState.def], [2550, 200]);
});

test("crown admits a fourth formal member; treasure copy only consumes a charge on an eligible item", () => {
  const campaign = campaignFixture();
  campaign.runCharacterState.permanentEffects.push({ id: "moonlight_box", sourceId: "box" });
  for (let index = 0; index < 3; index += 1) {
    campaign.activeNode = { id: `fire-${index}`, type: "campfire" };
    campaign.eventResolved = false;
    assert.ok(resolveStageTwoCampfire(campaign, "rest"));
  }
  assert.equal(campaign.moonlightBox.copies, 1);
  shopFixture(campaign, "legendary", "crown");
  assert.ok(buyShopItem(campaign, 0));
  assert.equal(campaign.moonlightBox.copies, 1);
  assert.equal(partyCapacity(campaign), 4);
  for (const id of ["gojo", "gun-devil-ally", "mahoraga-ally"]) assert.ok(recruitPartyMember(campaign, id, "test"));
  shopFixture(campaign, "rare", "gun_devil_fragment");
  campaign.activeShop.nodeId = campaign.activeNode.id = "shop2";
  activateVipCard(campaign, "vip_card");
  activateVipCard(campaign, "premium_vip_card");
  assert.equal(campaign.activeShop.slots[0].price, 7);
  assert.ok(buyShopItem(campaign, 0));
  assert.equal(campaign.essence, 193);
  assert.equal(campaign.moonlightBox.copies, 0);
  assert.equal(campaign.runCharacterState.permanentEffects.filter((item) => item.id === "gun_devil_fragment").length, 2);
  Object.assign(campaign, { status: "stage_transition", stageId: 2, stageTransition: { phase: "stage2_interlude" } });
  assert.equal(beginStageThree(campaign), "route");
  assert.equal(campaign.partyIds.length, 4);
});

test("any four mapped challenges can complete the sealed limbs, with no fifth limb", () => {
  const campaign = campaignFixture();
  campaign.sealedCard = { cardOwnerId: "naruto", headOwnerId: "naruto", limbs: [], powered: false };
  for (const id of ["ymir", "sukuna", "arima", "night_guy"]) assert.ok(grantSealedLimb(campaign, id));
  assert.ok(campaign.sealedCard.powered);
  assert.equal(grantSealedLimb(campaign, "yoru"), false);
  assert.equal(campaign.sealedCard.limbs.length, 4);
});
