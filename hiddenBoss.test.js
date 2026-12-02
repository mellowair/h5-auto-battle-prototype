import assert from "node:assert/strict";
import { test } from "node:test";
import { simulateBattle } from "./battle.js";
import { beginHiddenBossChallenge, claimApocalypseReward, completeSettlement, createCampaign, deferHiddenBossChallenge,
  finishBattle, prepareBattle, queueHiddenBossIntro, resolveCampaignEvent,
  resumeHiddenBossAtCampfire } from "./campaign.js";
import { STARTING_CHARACTERS } from "./characters.js";
import { fragmentCount, GUN_DEVIL, hiddenBossShotLayout, HIDDEN_BOSS_RULES, YORU } from "./hiddenBoss.js";
import { createRunCharacterState } from "./progression.js";

function campaignAtMakima() {
  const campaign = createCampaign(() => .5);
  const [hero, partner] = STARTING_CHARACTERS;
  const main = createRunCharacterState(hero, null);
  const teammate = createRunCharacterState(partner, null);
  campaign.playerId = hero.id;
  campaign.partyIds = [hero.id, partner.id];
  campaign.runCharacterState = main;
  campaign.partyStates = { [hero.id]: main, [partner.id]: teammate };
  campaign.stageId = 3;
  campaign.status = "settlement";
  campaign.settlementNext = "victory";
  campaign.currentBattle = { id: "makima-test", type: "boss", enemies: ["makima"] };
  return campaign;
}

test("Gun Devil bullets fly horizontally while the firing effect stays at ground level", () => {
  const arena = { left: 100, top: 200 };
  const gunFrame = { left: 440, top: 290, width: 200, height: 220 };
  const fighter = { left: 470, width: 90, bottom: 615 };
  const target = { left: 210, width: 90 };
  const shot = hiddenBossShotLayout(gunFrame, target, fighter, arena, { x: .16, y: .45 });
  assert.deepEqual(shot.start, { x: 372, y: 189 });
  assert.deepEqual(shot.end, { x: 155, y: shot.start.y });
  assert.deepEqual(shot.ground, { x: 415, y: 411 });
});

test("Gun Devil can kill the hero while surviving teammates finish both hidden-boss phases", () => {
  const result = simulateBattle([
    { id: "hero", name: "主角", team: "ally", row: "front", hp: 100, atk: 1, def: 0, spd: 1, critChance: 0 },
    { id: "partner-one", name: "伙伴一", team: "ally", row: "back", hp: 10000, atk: 100, def: 1000, spd: 10, critChance: 0 },
    { id: "partner-two", name: "伙伴二", team: "ally", row: "back", hp: 50000, atk: 40000, def: 10000, spd: 200, critChance: 0 },
    { ...GUN_DEVIL, critChance: 0 },
  ], () => .99, { playerId: "hero" });
  assert.ok(result.events.some((event) => event.attackerId === GUN_DEVIL.id &&
    event.targetId === "hero" && event.targetDied));
  assert.equal(result.events.filter((event) => event.type === "hidden-boss-phase").length, 1);
  assert.equal(result.outcome, "victory");
  assert.equal(result.finalCharacters.find((unit) => unit.id === "hero").currentHp, 0);
  assert.ok(result.finalCharacters.find((unit) => unit.id === "partner-two").currentHp > 0);
});

test("a teammate's hidden-boss victory settles rewards and revives the fallen hero", () => {
  const campaign = campaignAtMakima();
  const partnerId = campaign.partyIds[1];
  campaign.status = "combat";
  campaign.combatLaunched = true;
  campaign.currentBattle = { id: "hidden-boss-teammate-win", hiddenBoss: true };
  campaign.partyStates[partnerId].currentHp = 1000;
  const result = finishBattle(campaign, "victory", 0, [], [
    { id: campaign.playerId, originalTeam: "ally", currentHp: 0 },
    { id: partnerId, originalTeam: "ally", currentHp: 1000 },
  ]);
  assert.equal(result.next, "hidden_boss_win");
  assert.equal(campaign.runCharacterState.currentHp,
    Math.max(1, Math.floor(campaign.runCharacterState.maxHp * .05)));
  assert.equal(campaign.playerHp, campaign.runCharacterState.currentHp);
  assert.equal(campaign.partyStates[partnerId].currentHp, 1000);
  assert.ok(campaign.lastBattleRecovery.some((entry) => entry.characterId === campaign.playerId && entry.kind === "revive"));
  assert.equal(campaign.pendingApocalypseReward, true);
});

test("Makima completion leaves the fragment count unchanged", () => {
  const campaign = campaignAtMakima();
  campaign.partyStates[campaign.partyIds[1]].permanentEffects.push(
    { id: "gun_devil_fragment" }, { id: "gun_devil_fragment" });
  assert.equal(completeSettlement(campaign), "stage_transition");
  assert.equal(campaign.stageTransition.phase, "stage3_interlude");
  assert.equal(fragmentCount(campaign), 2);
  assert.equal(campaign.runCharacterState.permanentEffects.filter((item) => item.id === "gun_devil_fragment").length, 0);
  assert.equal(completeSettlement(campaign), null);
  assert.equal(fragmentCount(campaign), 2);
  assert.equal(campaign.hiddenBoss.storyShown, false);
});

test("four recorded fragments unlock the story once before Makima", () => {
  const campaign = campaignAtMakima();
  campaign.status = "route";
  campaign.runCharacterState.permanentEffects.push(...Array.from({ length: 4 }, () => ({ id: "gun_devil_fragment" })));
  assert.equal(queueHiddenBossIntro(campaign), true);
  assert.equal(campaign.status, "hidden_boss_intro");
  campaign.status = "route";
  assert.equal(queueHiddenBossIntro(campaign), false);
});

test("the story leads to a campfire challenge without repeating", () => {
  const campaign = campaignAtMakima();
  campaign.stageId = 3;
  campaign.status = "route";
  campaign.runCharacterState.permanentEffects.push(...Array.from({ length: 4 }, () => ({ id: "gun_devil_fragment" })));
  assert.equal(queueHiddenBossIntro(campaign), true);
  assert.equal(beginHiddenBossChallenge(campaign), false, "the first prompt only points to a future campfire");
  assert.equal(deferHiddenBossChallenge(campaign), true);
  assert.equal(queueHiddenBossIntro(campaign), false);
  campaign.status = "event";
  campaign.activeEventType = "campfire";
  campaign.activeNode = { id: "future-campfire", type: "campfire", status: "in_progress" };
  assert.equal(resumeHiddenBossAtCampfire(campaign), true);
  assert.equal(campaign.status, "hidden_boss_intro");
  assert.equal(campaign.activeNode.hiddenChallengeUsed, true);
  assert.equal(campaign.activeNode.status, "in_progress");
  assert.equal(resumeHiddenBossAtCampfire(campaign), false);
});

test("a deferred fragment challenge remains available after resting at a campfire", () => {
  const campaign = campaignAtMakima();
  campaign.status = "route";
  campaign.runCharacterState.permanentEffects.push(...Array.from({ length: 4 }, () => ({ id: "gun_devil_fragment" })));
  assert.equal(queueHiddenBossIntro(campaign), true);
  assert.equal(deferHiddenBossChallenge(campaign), true);
  campaign.status = "event";
  campaign.activeEventType = "campfire";
  campaign.activeNode = { id: "first-campfire", type: "campfire", status: "in_progress" };
  assert.ok(resolveCampaignEvent(campaign, "rest"));
  assert.equal(campaign.hiddenBoss.unlocked, true);
  assert.equal(campaign.hiddenBoss.resolved, false);
  campaign.activeNode = { id: "next-campfire", type: "campfire", status: "in_progress" };
  campaign.eventResolved = false;
  assert.equal(resumeHiddenBossAtCampfire(campaign), true);
  assert.equal(beginHiddenBossChallenge(campaign), true);
});

test("one continuous battle carries bullet holes into Yoru and absorbs partner stats once", () => {
  const campaign = campaignAtMakima();
  campaign.status = "route";
  campaign.runCharacterState.permanentEffects.push(...Array.from({ length: 4 }, () => ({ id: "gun_devil_fragment" })));
  assert.equal(queueHiddenBossIntro(campaign), true);
  assert.equal(deferHiddenBossChallenge(campaign), true);
  campaign.status = "event";
  campaign.activeEventType = "campfire";
  campaign.activeNode = { id: "hidden-boss-campfire", type: "campfire", status: "in_progress" };
  assert.equal(resumeHiddenBossAtCampfire(campaign), true);
  campaign.runCharacterState.maxHp = 100000;
  campaign.runCharacterState.currentHp = 95000;
  campaign.runCharacterState.atk = 5000;
  campaign.runCharacterState.def = 180;
  campaign.partyStates[campaign.partyIds[1]].maxHp = 4000;
  campaign.partyStates[campaign.partyIds[1]].currentHp = 3200;
  campaign.partyStates[campaign.partyIds[1]].atk = 400;
  campaign.partyStates[campaign.partyIds[1]].def = 100;
  campaign.partyStates[campaign.partyIds[1]].spd = 160;
  assert.equal(beginHiddenBossChallenge(campaign), true);
  const prepared = prepareBattle(campaign);
  const gun = prepared.roster.find((unit) => unit.id === GUN_DEVIL.id);
  assert.deepEqual([gun.hp, gun.atk, gun.def, gun.spd], [4500, 999, 220, 300]);
  gun.hp = gun.maxHp = gun.currentHp = 15000;
  assert.equal(prepared.roster.find((unit) => unit.id === campaign.playerId).currentHp, 100000);
  const result = simulateBattle(prepared.roster, () => .5, prepared.combatOptions);
  const phases = result.events.filter((event) => event.type === "hidden-boss-phase");
  assert.equal(phases.length, 1);
  assert.equal(phases[0].partnerId, campaign.partyIds[1]);
  assert.deepEqual(phases[0].absorbed, { maxHp: 2800, atk: 280, def: 70, spd: 112 });
  assert.deepEqual([phases[0].yoru.maxHp, phases[0].yoru.atk, phases[0].yoru.def, phases[0].yoru.spd],
    [Math.floor((YORU.hp + 2800) * .8), YORU.atk + 280, YORU.def + 70, YORU.spd + 112]);
  assert.ok(result.events.findIndex((event) => event.type === "hidden-boss-phase") >
    result.events.findIndex((event) => event.type === "attack" && event.targetId === GUN_DEVIL.id && event.targetDied));
  assert.ok(result.events.some((event) => event.bulletHoleStacks > 0));
  const gunSkills = result.events.filter((event) => event.attackerId === GUN_DEVIL.id && event.skillId === "gun-devil-charged-shot");
  assert.ok(gunSkills.length > 0);
  assert.ok(gunSkills.every((event) => event.round % 2 === 0));
  const yoruAttacks = result.events.filter((event) => event.type === "attack" && event.attackerId === YORU.id);
  assert.ok(yoruAttacks.length > 0);
  assert.equal(yoruAttacks[0].round, phases[0].round + 1);
  assert.equal(yoruAttacks[0].skilled, false);
  assert.equal(yoruAttacks[1].skilled, true);
  const counterIndex = result.events.findIndex((event) => event.type === "hidden-boss-counter");
  assert.ok(counterIndex > 0);
  assert.equal(result.events[counterIndex - 1].targetId, YORU.id);
  assert.equal(result.events[counterIndex - 1].yoruCounterTriggered, true);
  assert.equal(result.events.filter((event) => event.type === "battle-end").length, 1);
  assert.equal(result.outcome, "victory");
  const partnerHp = campaign.partyStates[campaign.partyIds[1]].currentHp;
  const player = result.finalCharacters.find((unit) => unit.id === campaign.playerId);
  assert.equal(finishBattle(campaign, result.outcome, player.currentHp, result.events, result.finalCharacters).status, "settlement");
  assert.equal(campaign.partyStates[campaign.partyIds[1]].currentHp, partnerHp);
  assert.equal(campaign.lastEssenceReward.amount, 15);
  assert.equal(campaign.essenceHistory.filter((entry) => entry.reason === "hidden_boss").length, 1);
  assert.equal(campaign.pendingApocalypseReward, true);
  assert.equal(claimApocalypseReward(campaign, campaign.playerId).level, 1);
  assert.equal(completeSettlement(campaign), "event");
  assert.equal(completeSettlement(campaign), null);
});
