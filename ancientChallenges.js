const art = (name) => `assets/ancient-challenges/${name}.png`;
const frames = (images) => ({ type: "frames", frames: images });

function unit(id, name, row, stats, animations = {}) {
  return { id, name, role: "隐藏挑战", team: "enemy", row, position: row,
    hp: stats[0], atk: stats[1], def: stats[2], spd: stats[3], visualId: id,
    passiveSkillId: { ymir: "ymir-rumbling", "founder-ymir": "founder-rumbling", "rumbling-titan": "rumbling-forward",
      mahoraga: "mahoraga-enemy-passive", sukuna: "sukuna-hidden-passive" }[id],
    asset: art(id), attackType: "ranged",
    animations: { idle: frames({ idle: art(id) }), ...animations } };
}

export const ANCIENT_UNITS = Object.freeze({
  ymir: unit("ymir", "尤弥尔", "back", [1200, 20, 20, 10], {
    summon: frames({ cast: art("ymir-summon") }),
  }),
  "founder-ymir": unit("founder-ymir", "始祖尤弥尔", "back", [6800, 650, 350, 200], {
    charge: frames({ cast: art("ymir-charge") }),
    grab: frames({ cast: art("ymir-grab") }),
    impact: frames({ cast: art("ymir-impact") }),
  }),
  "rumbling-titan": unit("rumbling-titan", "地鸣巨人", "front", [3000, 100, 260, 10], {
    advance: frames({ first: art("titan-advance"), second: art("titan-advance-2") }),
  }),
  sukuna: { ...unit("sukuna", "两面宿傩", "back", [10000, 888, 444, 444], {
    meleeAttack: { ...frames({ strike: art("sukuna-attack") }), impactFrames: ["strike"] },
    run: frames({ first: art("sukuna-move-1"), second: art("sukuna-move-2") }),
    open: { ...frames({ charge: art("sukuna-charge") }), impactFrames: ["charge"] },
    domain: frames({ cast: art("sukuna-domain-cast") }),
  }), attackType: "melee", meleeFromBack: true, slashAsset: art("sukuna-slash"),
    activeSkills: ["sukuna-open"], skillAnimationMap: { "sukuna-open": "open" } },
  mahoraga: { ...unit("mahoraga", "魔虚罗", "front", [2400, 400, 200, 100]),
    adaptationAsset: art("mahoraga-adapt"), slashAsset: art("mahoraga-sword") },
});

export const MAHORAGA_ALLY = {
  ...ANCIENT_UNITS.mahoraga, id: "mahoraga-ally", atk: 300, team: "ally", role: "正式队员", recruitOnly: true,
  baseStats: { maxHp: 2400, atk: 300, def: 200, spd: 100 }, activeSkills: [], passiveSkill: "mahoraga-sword",
  passiveSkillId: "mahoraga-sword",
};

export const ANCIENT_CHALLENGES = Object.freeze({
  ymir: { name: "始祖尤弥尔", treasureId: "giant_spinal_fluid", background: art("ymir-background"),
    warning: "⚠️ 尤弥尔会召唤地鸣巨人，首次倒下后将变身为始祖尤弥尔。",
    phaseBackground: art("founder-background") },
  sukuna: { name: "两面宿傩", treasureId: "sukuna_finger", background: art("sukuna-background"),
    warning: "⚠️ 两面宿傩会展开领域，并在生命值降低后召唤魔虚罗。",
    phaseBackground: art("sukuna-domain-background"), domainImpact: art("sukuna-domain-impact") },
});

export const RUMBLING_PORTAL = art("titan-portal");

export function treasureCount(campaign, treasureId) {
  return (campaign.partyIds ?? []).reduce((total, id) => total + (campaign.partyStates?.[id]?.permanentEffects
    ?.filter((effect) => effect.id === treasureId).length ?? 0), 0);
}

export function hiddenChallengeAvailable(campaign, id) {
  const rule = ANCIENT_CHALLENGES[id];
  if (!rule || campaign.ancientChallenges?.[id]?.attempted) return false;
  const sea = campaign.runCharacterState?.eventSeries?.sea;
  return treasureCount(campaign, rule.treasureId) >= 4 ||
    id === "ymir" && (Boolean(sea?.chapter1Completed && sea.rewards?.length && !sea.permanentExcluded) ||
      Object.values(campaign.runCharacterState?.eventResults ?? {}).some((record) => record.eventId === "sea_beyond_2"));
}

export function reduceForTreasures(base, count, perItem, minimum = 0) {
  return Math.max(minimum, Math.floor(base * Math.max(0, 100 - count * perItem) / 100));
}
