import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { initializeBattle } from "./battle.js";
import { awardPiggyBankInterest } from "./campaign.js";
import { STARTING_CHARACTERS } from "./characters.js";
import { createRunCharacterState, previewGrowingDrop } from "./progression.js";
import { generateShopInventory } from "./shop.js";
import { SKILL_DATA, TREASURE_DATA } from "./skills.js";
import { chooseTangSummon } from "./tangSummons.js";

test("Tang's eighth journey level cannot summon White Dragon Horse", () => {
  for (let step = 0; step < 100; step += 1)
    assert.notEqual(chooseTangSummon(8, [], () => step / 100), "white-horse");
});

test("Heavenly Restriction disables Kaneki active skills in both forms", () => {
  for (const skillId of ["kaneki-1000-7", "kaneki-2000-14"]) {
    const config = SKILL_DATA[skillId];
    const state = initializeBattle([
      { id: "kaneki", team: "ally", hp: 1000, atk: 100, def: 20, spd: 100,
        extraPassiveSkillIds: ["heavenly-restriction-book"],
        skills: [{ ...config, ...config.levels[1], level: 1 }] },
      { id: "foe", team: "enemy", hp: 1000, atk: 1, def: 1, spd: 1 },
    ]);
    assert.deepEqual(state.characters[0].skills, []);
    assert.deepEqual(state.characters[0].heavenlyDisabledSkillIds, [skillId]);
  }
});

test("growing rare treasure gains stop at one hundred percent extra", () => {
  const member = createRunCharacterState(STARTING_CHARACTERS[0]);
  member.permanentEffects.push(...Array.from({ length: 6 }, () => ({ id: "sukuna_finger" })));
  assert.equal(previewGrowingDrop(member, "sukuna_finger", 1).atk, 50);
  assert.equal(previewGrowingDrop(member, "sukuna_finger", 3).atk, 50);
});

test("shop guarantees an affordable Prison Realm and draws at most one medicine", () => {
  let spirit = 0;
  let hammer = 0;
  let belowThresholdMissing = 0;
  for (let seed = 0; seed < 500; seed += 1) {
    belowThresholdMissing += generateShopInventory(`v27-${seed}`, 3)
      .some((slot) => slot.itemId === "prison_realm") ? 0 : 1;
    const slots = generateShopInventory(`v27-${seed}`, 3, { prisonRealmGuaranteed: true });
    assert.equal(slots.length, 8);
    assert.equal(new Set(slots.map((slot) => slot.itemId)).size, 8);
    assert.equal(slots.find((slot) => slot.itemId === "prison_realm")?.price, 130);
    assert.ok(slots.filter((slot) => slot.categoryId === "medicine").length <= 1);
    assert.ok(slots.filter((slot) => slot.categoryId === "medicine").every((slot) => slot.itemId === "medicine_all_stats"));
    spirit += slots.some((slot) => slot.itemId === "white_spirit_blessing") ? 1 : 0;
    hammer += slots.some((slot) => slot.itemId === "oni_hammer") ? 1 : 0;
  }
  assert.ok(spirit > 0 && hammer > 0);
  assert.ok(belowThresholdMissing > 0);
});

test("Piggy Bank grants one capped interest payment after elite and boss wins", () => {
  assert.equal(TREASURE_DATA.piggy_bank.price, 20);
  const campaign = { partyIds: ["hero"], partyStates: { hero: { permanentEffects: [{ id: "piggy_bank" }] } },
    stageId: 2, essence: 59, essenceHistory: [] };
  assert.equal(awardPiggyBankInterest(campaign, { id: "ordinary", type: "normal" }), 0);
  assert.equal(awardPiggyBankInterest(campaign, { id: "elite-1", type: "elite" }), 5);
  assert.equal(campaign.essence, 64);
  assert.equal(awardPiggyBankInterest(campaign, { id: "elite-1", type: "elite" }), 0);
  campaign.essence = 200;
  assert.equal(awardPiggyBankInterest(campaign, { id: "boss-1", type: "boss" }), 10);
  assert.equal(campaign.essence, 210);
});

test("entry page displays version 2.7", () => {
  assert.match(readFileSync("index.html", "utf8"), /当前版本：2\.7/);
});
