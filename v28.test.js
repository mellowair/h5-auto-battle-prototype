import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { executeAttack, initializeBattle, simulateBattle } from "./battle.js";
import { createCampaign } from "./campaign.js";
import { STARTING_CHARACTERS } from "./characters.js";
import { createAdventureEventResult, createRunCharacterState, getAvailableAdventureEventIds } from "./progression.js";
import { grantSealedLimb, activateSealedCard } from "./sealedCard.js";
import { buyShopItem, generateShopInventory } from "./shop.js";
import { SKILL_DATA, TREASURE_DATA } from "./skills.js";

const fighter = (id, team, extra = {}) => ({ id, team, row: "front", hp: 1000,
  atk: 100, def: 0, spd: 10, critChance: 0, ...extra });

test("V2.8 damage rules and Darkness Devil debuff immunity", () => {
  const guarded = initializeBattle([fighter("hero", "ally", { atk: 1000 }),
    fighter("makima", "enemy", { hp: 10000 }), fighter("minion", "enemy", { stageThreeMinion: true })]);
  guarded.round = 1;
  assert.equal(executeAttack(guarded, guarded.characters[0], guarded.characters[1], () => .99).actualDamage, 300);
  guarded.characters[2].alive = false;
  assert.equal(executeAttack(guarded, guarded.characters[0], guarded.characters[1], () => .99).actualDamage, 1000);
  const gojo = initializeBattle([fighter("foe", "enemy"), fighter("gojo", "ally", { passiveSkillId: "gojo-infinity" })]);
  gojo.round = 1;
  assert.equal(executeAttack(gojo, gojo.characters[0], gojo.characters[1], () => .99).actualDamage, 40);
  const dark = initializeBattle([fighter("hero", "ally", { oniHammer: true }),
    fighter("darkness-devil", "enemy", { hp: 10000 })]);
  dark.round = 1;
  const hit = executeAttack(dark, dark.characters[0], dark.characters[1], () => .99,
    { skill: { ...SKILL_DATA["gojo-hollow"].levels[1], id: "gojo-hollow", level: 1 } });
  assert.ok(hit.actualDamage > 0);
  assert.equal(dark.characters[1].bleedStacks ?? 0, 0);
  assert.equal(dark.characters[1].gojoVulnerableUntilRound ?? 0, 0);
  assert.equal(SKILL_DATA["yoru-gun-summon"].levels[1].ignoreDefenseFraction, .5);
});

test("bleed batches expire independently and heal their living source", () => {
  const result = simulateBattle([fighter("hero", "ally", { hp: 5000, currentHp: 4000, atk: 20, oniHammer: true, spd: 20 }),
    fighter("foe", "enemy", { hp: 5000, atk: 1, spd: 1 })], () => .99, { playerId: "hero" });
  const dots = result.events.filter((event) => event.type === "trial-dot" && event.name === "流血" && event.targetId === "foe");
  assert.deepEqual(dots.slice(0, 7).map((event) => event.stacks), [1, 2, 3, 4, 5, 5, 5]);
  assert.equal(dots[0].bleedHeals.find((heal) => heal.sourceId === "hero")?.healed, Math.floor(dots[0].damage * .4));
  const burst = initializeBattle([fighter("hero", "ally", { atk: 20, oniHammer: true }),
    fighter("foe", "enemy", { hp: 100000 })]);
  burst.round = 1;
  for (let i = 0; i < 10; i += 1) executeAttack(burst, burst.characters[0], burst.characters[1], () => .99);
  assert.equal(burst.characters[1].bleedStacks, 10);
  const shared = simulateBattle([
    fighter("first", "ally", { hp: 5000, currentHp: 4000, atk: 1, oniHammer: true, spd: 20 }),
    fighter("second", "ally", { hp: 5000, currentHp: 4000, atk: 1, oniHammer: true, spd: 15 }),
    fighter("foe", "enemy", { hp: 10000, currentHp: 17, atk: 1, spd: 1 }),
  ], () => .99, { playerId: "first" });
  const firstTick = shared.events.find((event) => event.type === "trial-dot" && event.name === "流血" && event.targetId === "foe");
  assert.equal(firstTick.damage, 15);
  assert.deepEqual(firstTick.bleedHeals.map(({ sourceId, healed }) => [sourceId, healed]), [["first", 2], ["second", 2]]);
});

test("slot event is recorded on entry and Hakari book has its new two prices", () => {
  const run = createRunCharacterState(STARTING_CHARACTERS[0]);
  assert.ok(getAvailableAdventureEventIds(run, 1, [run], 3).includes("slot_machine"));
  createAdventureEventResult(run, "slot-1", "slot_machine", () => .5, [run], 3);
  assert.ok(!getAvailableAdventureEventIds(run, 1, [run], 4).includes("slot_machine"));
  assert.equal(createAdventureEventResult(run, "slot-2", "slot_machine", () => .5, [run], 4), null);
  assert.equal(TREASURE_DATA.mystery_card.price, 40);
  assert.equal(generateShopInventory("hakari-v28", 3, { hakariBookUnlocked: false })
    .find((slot) => slot.itemId === "hakari_book")?.price ?? 80, 80);
  assert.ok(Array.from({ length: 300 }, (_, seed) => generateShopInventory(`hakari-v28-${seed}`, 3))
    .some((slots) => slots.some((slot) => slot.itemId === "hakari_book")));
  assert.ok(Array.from({ length: 300 }, (_, seed) => generateShopInventory(`hakari-discount-${seed}`, 3,
    { hakariBookUnlocked: true })).some((slots) => slots.some((slot) => slot.itemId === "hakari_book" && slot.price === 30)));
});

test("mystery card gates head purchase and records three specified limbs without a fabricated fourth", () => {
  const campaign = createCampaign(() => .5);
  const hero = STARTING_CHARACTERS[0];
  campaign.playerId = hero.id;
  campaign.partyIds = [hero.id];
  campaign.partyStates = { [hero.id]: createRunCharacterState(hero) };
  campaign.runCharacterState = campaign.partyStates[hero.id];
  campaign.stageId = 3;
  campaign.essence = 100;
  campaign.status = "shop";
  campaign.activeNode = { id: "shop" };
  campaign.activeShop = { nodeId: "shop", slots: [
    { itemId: "mystery_card", categoryId: "legendary", available: true, purchased: false },
    { itemId: "sealed_head", categoryId: "legendary", available: true, purchased: false },
  ], purchases: [] };
  assert.equal(buyShopItem(campaign, 1, hero.id), false);
  assert.ok(buyShopItem(campaign, 0, hero.id));
  assert.equal(campaign.essence, 60);
  const hpBeforeHead = campaign.partyStates[hero.id].maxHp;
  assert.ok(buyShopItem(campaign, 1, hero.id));
  assert.equal(campaign.essence, 30);
  assert.equal(campaign.partyStates[hero.id].maxHp, hpBeforeHead + Math.floor(hpBeforeHead * .1));
  assert.equal(campaign.sealedCard.headOwnerId, hero.id);
  const member = campaign.partyStates[hero.id];
  const atk = member.atk, def = member.def;
  for (const key of ["night_guy", "yoru", "arima"]) assert.ok(grantSealedLimb(campaign, key));
  assert.equal(member.atk, atk + 60);
  assert.equal(member.def, def + 60);
  assert.equal(grantSealedLimb(campaign, "yoru"), false);
  assert.equal(grantSealedLimb(campaign, "fourth-unknown"), false);
  assert.equal(activateSealedCard(campaign), false);
  assert.equal(campaign.sealedCard.powered, false);
  campaign.sealedCard.limbs.push("test-only-fourth");
  assert.equal(activateSealedCard(campaign), true);
  assert.equal(activateSealedCard(campaign), false);
  assert.equal(member.permanentEffects.filter((effect) => effect.id === "card_power").length, 1);
  assert.ok(existsSync(TREASURE_DATA.mystery_card.image));
  assert.ok(!generateShopInventory("sealed-before", 3).some((slot) => slot.itemId === "sealed_head"));
  assert.ok(Array.from({ length: 500 }, (_, seed) => generateShopInventory(`sealed-after-${seed}`, 3,
    { sealedHeadUnlocked: true, mysteryCardOwned: true })).some((slots) => slots.some((slot) => slot.itemId === "sealed_head")));
});

test("sealed head first attack bypasses defense and card power ends before round six", () => {
  const head = initializeBattle([fighter("hero", "ally", { atk: 200, sealedHead: true }),
    fighter("foe", "enemy", { hp: 1000, def: 200 })]);
  head.round = 1;
  const first = executeAttack(head, head.characters[0], head.characters[1], () => .99);
  const second = executeAttack(head, head.characters[0], head.characters[1], () => .99);
  assert.equal(first.actualDamage, 200);
  assert.equal(second.actualDamage, 66);
  const powered = simulateBattle([fighter("hero", "ally", { hp: 10000, atk: 200, def: 100,
    sealedCardPower: true, spd: 20 }), fighter("foe", "enemy", { hp: 10000, atk: 1, spd: 1 })],
  () => .99, { playerId: "hero" });
  assert.ok(powered.events.some((event) => event.type === "sealed-card-power-end" && event.round === 6));
  const ended = powered.finalCharacters.find((unit) => unit.id === "hero");
  assert.equal(ended.sealedCardPowerActive, false);
});
