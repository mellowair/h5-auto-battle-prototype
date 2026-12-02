import { MAHORAGA_ALLY } from "./ancientChallenges.js";
import { GUN_DEVIL } from "./hiddenBoss.js";

export const NORMAL_ENEMY_APPEARANCES = Object.freeze({
  giant: { id: "giant", name: "巨人", asset: "assets/normal-enemies/giant.png" },
  slime: { id: "slime", name: "史莱姆", asset: "assets/normal-enemies/slime.png" },
  mage: { id: "mage", name: "小法师", asset: "assets/normal-enemies/mage.png" },
  lubu: { id: "lubu", name: "吕布", asset: "assets/normal-enemies/lubu.png" },
  dementor: { id: "dementor", name: "摄魂怪", asset: "assets/normal-enemies/dementor.png" },
  jack: { id: "jack", name: "剪刀手爱德华", asset: "assets/normal-enemies/edward.png" },
  deep_sea_king: { id: "deep_sea_king", name: "深海王", asset: "assets/normal-enemies/deep-sea-king.png" },
  gollum: { id: "gollum", name: "咕噜", asset: "assets/normal-enemies/gollum.png" },
  teruhashi: { id: "teruhashi", name: "照桥心美", asset: "assets/normal-enemies/teruhashi.png" },
  bull_king: { id: "bull_king", name: "牛魔王", asset: "assets/normal-enemies/bull-king.png" },
  headless_knight: { id: "headless_knight", name: "无头骑士", asset: "assets/normal-enemies/headless-knight.png" },
  anubis: { id: "anubis", name: "阿努比斯", asset: "assets/normal-enemies/anubis.png" },
  loki: { id: "loki", name: "洛基", asset: "assets/normal-enemies/loki.png" },
  medusa: { id: "medusa", name: "美杜莎", asset: "assets/normal-enemies/medusa.png" },
  shiji: { id: "shiji", name: "石矶娘娘", asset: "assets/normal-enemies/shiji.png" },
});

export const STAGE_TWO_NORMAL_PASSIVES = Object.freeze({
  lubu: { name: "无双", description: "第一回合普通攻击的攻击力翻倍。" },
  dementor: { name: "摄魂反噬", description: "每次受到有效攻击后，向攻击者反弹实际伤害的 5%。" },
  jack: { name: "剪刀穿刺", description: "每第三次普通攻击造成无视防御的真实伤害。" },
  deep_sea_king: { name: "深海护甲", description: "每次普通攻击后，本场战斗 DEF +5。" },
  teruhashi: { name: "心美的注视", description: "每次受到有效攻击后，有 20% 概率眩晕攻击者一次行动。" },
  gollum: { name: "魔戒诅咒", description: "若 5 回合内未被击败，第 5 回合结束时偷取玩家最多 3 点精华。" },
});

export const STAGE_THREE_NORMAL_PASSIVES = Object.freeze({
  bull_king: { name: "牛魔护体", description: "战斗开始时 DEF +50。" },
  headless_knight: { name: "无头狂战", description: "战斗开始时 ATK +100、DEF -50。" },
  anubis: { name: "冥界庇护", description: "战斗开始时最大 HP 和当前 HP +400。" },
  loki: { name: "诡计之力", description: "战斗开始时 ATK +70。" },
  medusa: { name: "石化凝视", description: "攻击命中时有 20% 概率使目标眩晕，跳过下一次行动。" },
  shiji: { name: "石矶咒术", description: "攻击命中时有 40% 概率沉默目标，使其下一回合无法释放主动技能。" },
});

// Final stage-two normal-enemy stats by stage-local visited step.
export const STAGE_TWO_NORMAL_ENEMY_BASE_STATS = Object.freeze({
  guard: Object.freeze({ hp: 1500, atk: 130, def: 90, spd: 60 }),
  mage: Object.freeze({ hp: 1200, atk: 160, def: 50, spd: 30 }),
});
export const STAGE_TWO_NORMAL_ENEMY_TIERS = Object.freeze([
  Object.freeze({ maxStep: 5, guard: STAGE_TWO_NORMAL_ENEMY_BASE_STATS.guard, mage: STAGE_TWO_NORMAL_ENEMY_BASE_STATS.mage }),
  Object.freeze({ maxStep: 10, guard: Object.freeze({ hp: 1800, atk: 150, def: 100, spd: 65 }), mage: Object.freeze({ hp: 1400, atk: 180, def: 60, spd: 40 }) }),
  Object.freeze({ maxStep: Infinity, guard: Object.freeze({ hp: 1900, atk: 160, def: 110, spd: 70 }), mage: Object.freeze({ hp: 1500, atk: 200, def: 70, spd: 50 }) }),
]);

// Third-stage ordinary encounters use stage-local steps and final combat stats.
export const STAGE_THREE_NORMAL_ENEMY_TIERS = Object.freeze([
  Object.freeze({ maxStep: 6, guard: Object.freeze({ hp: 2400, atk: 250, def: 140, spd: 75 }), mage: Object.freeze({ hp: 1800, atk: 320, def: 105, spd: 90 }) }),
  Object.freeze({ maxStep: 12, guard: Object.freeze({ hp: 2800, atk: 310, def: 160, spd: 85 }), mage: Object.freeze({ hp: 2100, atk: 390, def: 120, spd: 100 }) }),
  Object.freeze({ maxStep: Infinity, guard: Object.freeze({ hp: 3200, atk: 370, def: 180, spd: 95 }), mage: Object.freeze({ hp: 2400, atk: 460, def: 140, spd: 110 }) }),
]);

// Encounter-only enemies. Their combat copies are created in campaign.js.
export const EVENT_ENEMY_DATA = Object.freeze({
  hakari: {
    id: "hakari", name: "秤金次", team: "enemy", role: "老虎机挑战者", row: "front", position: "front",
    hp: 1, atk: 1, def: 1, spd: 1, attackType: "melee", deathPose: "cute-flop",
    asset: "assets/event-enemies/hakari/idle.png", visualId: "hakari", rosterOrder: 1,
    extraPassiveSkillIds: ["hakari-gamble"],
    passiveEffectAssets: {
      1: "assets/event-enemies/hakari/passive-1-2.png", 2: "assets/event-enemies/hakari/passive-1-2.png",
      3: "assets/event-enemies/hakari/passive-3-4.png", 4: "assets/event-enemies/hakari/passive-3-4.png",
      5: "assets/event-enemies/hakari/passive-5.png", 6: "assets/event-enemies/hakari/passive-6.png",
    },
    coinEffectAsset: "assets/event-enemies/hakari/coin-effect.png",
    animations: {
      idle: { type: "frames", frames: { idle: "assets/event-enemies/hakari/idle.png" } },
      run: { type: "frames", frames: {
        first: "assets/event-enemies/hakari/run-1.png", second: "assets/event-enemies/hakari/run-2.png" } },
      meleeAttack: { type: "frames", frames: { punch: "assets/event-enemies/hakari/attack.png" } },
    },
  },
  suzuya: {
    id: "suzuya", name: "铃屋什造", team: "enemy", role: "奇遇敌人", row: "front", position: "front",
    hp: 2400, atk: 250, def: 130, spd: 100, attackType: "melee", deathPose: "cute-flop",
    asset: "assets/event-enemies/suzuya.png", visualId: "suzuya", rosterOrder: 1,
    animations: { idle: { type: "frames", frames: { idle: "assets/event-enemies/suzuya.png" } }, meleeAttack: { type: "frames", frames: { punch: "assets/event-enemies/suzuya-punch.png" }, impactFrames: ["punch"] } },
    everyThirdNormalAttack: { id: "jason", name: "杰森！", maxHpRatio: .08,
      description: "每第 3 次普通攻击若命中并造成有效伤害，永久降低存活目标当前最大 HP 的 8%（最低保留 1 点最大 HP）；这不是额外伤害。" },
  },
  six_ear: {
    id: "six_ear", name: "六耳猕猴", team: "enemy", role: "真假美猴王", row: "front", position: "front",
    hp: 1, atk: 1, def: 1, spd: 1, attackType: "melee", deathPose: "cute-flop",
    asset: "assets/stage2-enemies/jack-placeholder.svg", visualId: "six_ear", rosterOrder: 1,
    deathAnimation: { type: "frames", frames: { down: "assets/event-enemies/six-ear-death.png" } },
    mimicPassive: { id: "true-false-monkey-king", name: "真假美猴王" },
  },
  dina: {
    id: "dina", name: "戴娜", team: "enemy", role: "巨人", row: "back", position: "back",
    hp: 1000, atk: 80, def: 60, spd: 5, attackType: "melee", deathPose: "cute-flop",
    asset: "assets/event-enemies/dina.png", visualId: "dina", rosterOrder: 2,
    summonPassive: { name: "召唤巨人", firstRound: 2, everyRounds: 6, unitId: "guard" },
  },
  gilgamesh: {
    id: "gilgamesh", name: "吉尔伽美什", team: "enemy", role: "王", row: "back", position: "back",
    hp: 2800, atk: 450, def: 120, spd: 140, dodgeRateBonus: 0.30, skillDodgeRateBonus: 0.15, attackType: "magic",
    asset: "assets/event-enemies/gilgamesh.png", visualId: "gilgamesh", activeSkills: ["gilgamesh-enuma-elish"],
    skillAnimationMap: { "gilgamesh-enuma-elish": "enuma" },
    animations: { idle: { type: "frames", frames: { idle: "assets/event-enemies/gilgamesh.png" } }, enuma: { type: "frames", frames: { raise: "assets/event-enemies/gilgamesh-sword.png" } } },
    skillVisualTimelines: { enuma: { chargeMs: 700, launchMs: 500, fallMs: 1000, impactMs: 1700, totalMs: 2200, beamOriginX: .40, beamOriginY: .38, beamAngle: -120, beamScale: 1.4, fallScale: 2.5, effect: "assets/event-enemies/gilgamesh-beam.png" } },
  },
  arima: {
    id: "arima", name: "有马贵将", team: "enemy", role: "白色死神", row: "front", position: "front",
    hp: 3800, atk: 550, def: 160, spd: 180, attackType: "melee", stageThreeKind: "arima",
    asset: "assets/event-enemies/arima/idle.png", visualId: "arima", activeSkills: ["arima-pierce"],
    extraPassiveSkillIds: ["arima-insight", "arima-crit", "arima-guard"],
    weaknessAsset: "assets/event-enemies/arima/weakpoint.png",
    skillAnimationMap: { "arima-pierce": "pierce" },
    skillVisualTimelines: { "arima-pierce": { castMs: 360, moveMs: 430, holdMs: 240, returnMs: 420 } },
    animations: {
      idle: { type: "frames", frames: { idle: "assets/event-enemies/arima/idle.png" } },
      pierce: { type: "frames", frames: { charge: "assets/event-enemies/arima/pierce-charge.png", thrust: "assets/event-enemies/arima/pierce-thrust.png" } },
      passive2: { type: "frames", frames: { trigger: "assets/event-enemies/arima/passive2.png" } },
      passive3: { type: "frames", frames: { block: "assets/event-enemies/arima/guard.png" } },
    },
  },
});

// Trial-only opponents. Their stage-two row-template stats are assigned in campaign.js.
// Their stage-two row-template stats are assigned in campaign.js.
export const TRIAL_ENEMY_DATA = Object.freeze({
  heracles: { id: "heracles", name: "赫拉克勒斯", team: "enemy", type: "elite", role: "诸神试炼 · 力量", row: "front", position: "front",
    hp: 3000, atk: 420, def: 180, spd: 100, asset: "assets/trial-enemies/赫拉克勒斯.png", visualId: "heracles", attackType: "melee",
    activeSkills: ["heracles-nine-heads"], trialPassive: "heracles", trialPassiveSkill: { name: "不死试炼", description: "首次倒地后 ATK 降低 100，进入不死模式；再承受 6 次有效攻击命中后倒下。" }, rosterOrder: 2,
    skillAnimationMap: { "heracles-nine-heads": "nineHeads" },
    animations: { idle: { type: "frames", frames: { idle: "assets/trial-enemies/赫拉克勒斯.png" } },
      meleeAttack: { type: "frames", frames: { punch: "assets/trial-enemies/赫拉克勒斯攻击.png" }, impactFrames: ["punch"] },
      fallen: { type: "frames", frames: { down: "assets/trial-enemies/赫拉克勒斯倒地.png" } },
      invincible: { type: "frames", frames: { awaken: "assets/trial-enemies/赫拉克勒斯被动.png" } },
      phase2Idle: { type: "frames", frames: { idle: "assets/trial-enemies/赫拉克勒斯二阶段待机.png" } },
      phase2MeleeAttack: { type: "frames", frames: { punch: "assets/trial-enemies/赫拉克勒斯二阶段攻击.png" }, impactFrames: ["punch"] },
      nineHeads: { type: "frames", frames: { charge: "assets/trial-enemies/赫拉克勒斯蓄力.png", strike: "assets/trial-enemies/赫拉克勒斯技能.png" }, durationsMs: [500, 450] } } },
  odin: { id: "odin", name: "奥丁", team: "enemy", type: "elite", role: "诸神试炼 · 智慧", row: "back", position: "back",
    hp: 3700, atk: 630, def: 120, spd: 100, asset: "assets/trial-enemies/奥丁.png", visualId: "odin", attackType: "magic", attackAnimation: "magicAttack",
    activeSkills: ["odin-gungnir"], extraPassiveSkillIds: ["odin-ravens"], trialPassive: "odin", trialPassiveSkill: { name: "奥丁的庇护", description: "每 5 回合循环减伤：第 1 至 5 回合分别减免 50%、40%、30%、20%、0%。" }, rosterOrder: 2,
    projectileAsset: "assets/trial-enemies/奥丁施法素材.png",
    skillAnimationMap: { "odin-gungnir": "gungnir" },
    animations: { idle: { type: "frames", frames: { idle: "assets/trial-enemies/奥丁.png" } },
      magicAttack: { type: "frames", frames: { cast: "assets/trial-enemies/奥丁施法1.png" } },
      gungnir: { type: "frames", frames: { cast: "assets/trial-enemies/奥丁施法1.png" } },
      passive1: { type: "frames", frames: { trigger: "assets/trial-enemies/奥丁被动1.png" } },
      passive2: { type: "frames", frames: { trigger: "assets/trial-enemies/奥丁被动2.png" } },
      death: { type: "frames", frames: { down: "assets/trial-enemies/奥丁倒地.png" } } } },
  zhang_jiao: { id: "zhang_jiao", name: "张角", team: "enemy", role: "试炼敌人", row: "back", position: "back",
    asset: "assets/trial-enemies/zhang-jiao.png", visualId: "zhang_jiao", attackType: "magic", activeSkills: ["zhang-jiao-lightning"] },
  jogo: { id: "jogo", name: "漏壶", team: "enemy", role: "试炼敌人", row: "front", position: "front",
    asset: "assets/trial-enemies/jogo.png", visualId: "jogo", attackType: "magic", trialPassive: "jogo", trialPassiveSkill: { name: "灼烧", description: "攻击造成有效伤害时，使目标增加 5 层灼烧。" } },
  esdeath: { id: "esdeath", name: "艾斯德斯", team: "enemy", role: "试炼敌人", row: "back", position: "back",
    asset: "assets/trial-enemies/esdeath.png", visualId: "esdeath", attackType: "magic", trialPassive: "esdeath", trialPassiveSkill: { name: "冰冻", description: "开战冻结所有存活对手至第 2 回合，并使其战斗 SPD -80。" } },
  hidan: { id: "hidan", name: "飞段", team: "enemy", role: "试炼敌人", row: "front", position: "front",
    asset: "assets/trial-enemies/hidan.png", visualId: "hidan", attackType: "melee", trialPassive: "hidan", trialPassiveSkill: { name: "不死诅咒", description: "受到的伤害延迟 3 个战斗回合结算。" } },
  nami: { id: "nami", name: "娜美", team: "enemy", role: "试炼敌人", row: "back", position: "back",
    asset: "assets/trial-enemies/nami.png", visualId: "nami", attackType: "melee", trialPassive: "ah_fu", trialPassiveSkill: { name: "窃取", description: "开战偷取一名对手至多 15 DEF；第 5 回合逃离，被击败则归还。" } },
  scorpion_lailai: { id: "scorpion_lailai", name: "蝎子莱莱", team: "enemy", role: "试炼敌人", row: "front", position: "front",
    asset: "assets/trial-enemies/scorpion-lailai.png", visualId: "scorpion_lailai", attackType: "melee", trialPassive: "scorpion_lailai", trialPassiveSkill: { name: "疗伤", description: "受到有效伤害时，为每名存活队友恢复该次伤害 30% 的 HP。" } },
});

// All balance values and lineup order live here.
export const CHARACTER_DATA = [
  {
    id: "naruto", name: "鸣人", team: "ally", role: "战士", row: "front", position: "front",
    hp: 1600, atk: 190, def: 70, spd: 85, baseStats: { maxHp: 1600, atk: 190, def: 70, spd: 85, critRate: 0.05, critMultiplier: 1.5 },
    activeSkills: ["shadow-clone-rush", "rasengan"], passiveSkillId: "jinchuriki", attackType: "melee",
    skillAnimationMap: { "shadow-clone-rush": "skill1_shadow_clone", rasengan: "skill2_rasengan" },
    skill: { id: "shadow-clone-rush", name: "影分身突袭", chance: 0.45, multiplier: 1.8, effectType: "damage", attackType: "melee" }, deathPose: "cute-flop",
    asset: "assets/naruto-v2/frames/idle.svg", rosterOrder: 0,
    animations: {
      idle: { type: "frames", frames: {
        idle: "assets/naruto-v2/frames/idle.svg",
      } },
      fall: { type: "static", asset: "assets/naruto-v2/frames/idle.svg" },
      pose: { type: "frames", frames: {
        landed: "assets/naruto-v2/frames/idle.svg",
        surprised: "assets/naruto-v2/frames/surprised.svg",
        scratch: "assets/naruto-v2/frames/hand_head.svg",
        smile: "assets/naruto-v2/frames/smile_thumbs_up.svg",
        "thumbs-up": "assets/naruto-v2/frames/smile_thumbs_up.svg",
      } },
      run: { type: "frames", frames: {
        run_a: "assets/naruto-v2/frames/run_a.svg",
        run_b: "assets/naruto-v2/frames/run_b.svg",
      } },
      meleeAttack: { type: "frames", frames: {
        ready: "assets/naruto-v2/frames/idle.svg",
        approach: "assets/naruto-v2/frames/run_a.svg",
        punch_1: "assets/naruto-v2/frames/punch.svg",
        recover: "assets/naruto-v2/frames/run_b.svg",
      } },
      hit: { type: "frames", frames: {
        hurt: "assets/naruto-v2/frames/hit_x.svg",
        dizzy: "assets/naruto-v2/frames/hit_x.svg",
        recover: "assets/naruto-v2/frames/idle.svg",
      } },
      skill1_shadow_clone: { type: "frames", frames: {
        skill1_1: "assets/naruto-v2/skills/skill1_1.png",
        skill1_2: "assets/naruto-v2/skills/skill1_2.png",
        skill1_3: "assets/naruto-v2/skills/skill1_3.png",
        skill1_4: "assets/naruto-v2/skills/skill1_4.png",
      }, durationsMs: [180, 180, 220, 260], loop: false },
      skill2_rasengan: { type: "frames", frames: {
        skill2_1: "assets/naruto-v2/skills/skill2_1.png",
        skill2_2: "assets/naruto-v2/skills/skill2_2.png",
        skill2_3: "assets/naruto-v2/skills/skill2_3.png",
        skill2_4: "assets/naruto-v2/skills/skill2_4.png",
      }, durationsMs: [160, 180, 200, 260], loop: false },
    },
  },
  {
    id: "guard", name: "守卫", team: "enemy", role: "守卫", row: "front", position: "front",
    hp: 500, atk: 60, def: 40, spd: 30, baseStats: { maxHp: 500, atk: 60, def: 40, spd: 30, critRate: 0.05, critMultiplier: 1.5 },
    activeSkills: [], passiveSkillId: null, skill: null, attackType: "melee", deathPose: "cute-flop",
    asset: NORMAL_ENEMY_APPEARANCES.giant.asset, rosterOrder: 1,
  },
  {
    id: "mage", name: "法师", team: "enemy", role: "法师", row: "back", position: "back",
    hp: 400, atk: 70, def: 20, spd: 30, baseStats: { maxHp: 400, atk: 70, def: 20, spd: 30, critRate: 0.05, critMultiplier: 1.5 },
    activeSkills: [], passiveSkillId: null, skill: null, attackType: "magic", deathPose: "cute-flop",
    asset: NORMAL_ENEMY_APPEARANCES.mage.asset, rosterOrder: 2,
  },
];

const deidaraV2Frames = (folder, names) => Object.fromEntries(
  names.map((name) => [name, `assets/deidara-v2/${folder}/${name}.png`]),
);

// Boss-only art configuration. The guard template remains the data source; battle copies use this animation set.
export const DEIDARA_ANIMATIONS = {
  idle: { type: "frames", loop: true, frames: deidaraV2Frames("idle", ["idle_1"]) },
  run: { type: "frames", frames: { run_1: "assets/deidara-v2/idle/idle_1.png" } },
  meleeAttack: { type: "frames", frames: deidaraV2Frames("skill1", ["skill1_1", "skill1_2", "skill1_3", "skill1_4"]) },
  attack: { type: "frames", frames: deidaraV2Frames("skill1", ["skill1_1", "skill1_2", "skill1_3", "skill1_4"]) },
  hit: { type: "frames", frames: {
    hurt: "assets/deidara-v2/hit/hit_1.png",
    dizzy: "assets/deidara-v2/hit/hit_1.png",
  } },
  death: { type: "frames", frames: deidaraV2Frames("death", ["death_1"]) },
  spawn: { type: "frames", frames: { spawn_1: "assets/deidara-v2/idle/idle_1.png" } },
  victory: { type: "frames", frames: { victory_1: "assets/deidara-v2/idle/idle_1.png" } },
  skill1: { type: "frames", frames: deidaraV2Frames("skill1", ["skill1_1", "skill1_2", "skill1_3", "skill1_4"]) },
  skill2: { type: "frames", frames: deidaraV2Frames("skill2", ["skill2_1", "skill2_2", "skill2_3", "skill2_4"]) },
};

// Shared combat tuning. Keep evasion and critical parameters centralized.
export const COMBAT_RULES = {
  baseDodgeChance: 0.02,
  dodgePerSpeed: 0.03 / 80,
  maxDodgeChance: 0.99,
  skillDodgeChanceCap: 0.25,
  skillDodgeFactor: 1 / 3,
  baseCritChance: 0.05,
  maxCritChance: 1,
  critMultiplier: 1.5,
};

// Timings are defined once here; app.js passes them to CSS as custom properties.
export const ANIMATION_TIMING = {
  opening: { blackMs: 400, warningMs: 1900, warningBlinkMs: 920, cityRevealMs: 1600, skyRedMs: 3000, transitionMs: 350 },
  entryDropMs: 1050,
  entryDustDelayMs: 950,
  entryPoseMs: 2000,
  boss: { c0WarningMs: 2400, c0ExplosionMs: 1600, deidaraSpawnFrameMs: 170, defeatFallMs: 1900, defeatHoldMs: 3000 },
  elite: { domainDurationMs: 2000, domainRevealDelayMs: 500, bombEscapeDurationMs: 2000 },
  attack: {
    fastPlaybackMultiplier: 2,
    skillAnimationSlowdownMultiplier: 2.4,
    eventGapMs: 330,
    melee: { rushMs: 500, punchMs: 320, recoveryMs: 500, runFrameMs: 125 },
    ranged: { actionMs: 780 },
    magic: { actionMs: 900 },
    deathMs: 520,
    resultHoldMs: 680,
  },
};

// Small initial choice for the opening flow; the broader character pool is out of scope.
export const STARTING_CHARACTERS = [
  { ...CHARACTER_DATA.find((character) => character.id === "naruto"), entryPose: "naruto",
    poseSequence: [
      { state: "landed", caption: "", duration: 220 },
      { state: "surprised", caption: "诶？", duration: 260 },
      { state: "scratch", caption: "嘿嘿……", duration: 430 },
      { state: "smile", caption: "准备好了！", duration: 370 },
      { state: "thumbs-up", caption: "出发！", duration: 370 },
      { state: "thumbs-up", caption: "出发！", duration: 350 },
    ] },
  {
    id: "eren", name: "艾伦", team: "ally", role: "调查兵", row: "front", position: "front",
    hp: 2100, atk: 140, def: 100, spd: 50, baseStats: { maxHp: 2100, atk: 140, def: 100, spd: 50, critRate: 0.05, critMultiplier: 1.5 },
    activeSkills: ["eren-free-will", "eren-tatakae"], passiveSkillId: "eren-2000-years", skill: null, attackType: "melee", deathPose: "cute-flop",
    asset: "assets/eren-v1/idle.png", rosterOrder: 0, entryPose: "steady",
    skillAnimationMap: { "eren-free-will": "skill1", "eren-tatakae": "skill2" },
    poseSequence: [
      { state: "landed", caption: "", duration: 380 },
      { state: "ready", caption: "", duration: 2000 },
    ],
    animations: {
      idle: { type: "frames", frames: { idle: "assets/eren-v1/idle.png" } },
      fall: { type: "frames", frames: {
        drop_start: "assets/eren-v1/fall_2.png",
        impact: "assets/eren-v1/fall_1.png",
        rebound: "assets/eren-v1/fall_2.png",
      }, durationsMs: [2000, 680, 300] },
      pose: { type: "frames", frames: {
        landed: "assets/eren-v1/fall_2.png",
        ready: "assets/eren-v1/idle.png",
      } },
      run: { type: "frames", frames: {
        run_a: "assets/eren-v1/run_a.png",
        run_b: "assets/eren-v1/run_b.png",
      }, durationsMs: [170, 170] },
      meleeAttack: { type: "frames", frames: {
        windup: "assets/eren-v1/attack_windup.png",
        strike: "assets/eren-v1/punch.png",
        recover: "assets/eren-v1/attack_recover.png",
      }, impactFrames: ["windup", "strike", "recover"], durationsMs: [90, 140, 90] },
      hit: { type: "frames", frames: {
        hurt: "assets/eren-v1/hit.png",
        dizzy: "assets/eren-v1/hit.png",
        recover: "assets/eren-v1/idle.png",
      } },
      dodge: { type: "frames", frames: { step: "assets/eren-v1/dodge.png" } },
      death: { type: "frames", frames: { fall: "assets/eren-v1/death.png" } },
      skill1: { type: "frames", frames: {
        skill1_1: "assets/eren-v1/skill1_1.png",
        skill1_2: "assets/eren-v1/skill1_2.png",
        skill1_3: "assets/eren-v1/skill1_3.png",
      }, durationsMs: [420, 240, 300], loop: false },
      skill2: { type: "frames", frames: {
        skill2_1: "assets/eren-v1/skill2_1.png",
        skill2_2: "assets/eren-v1/skill2_2.png",
      }, durationsMs: [420, 400], loop: false },
    },
  },
  {
    id: "kaneki", name: "金木研", team: "ally", role: "刺客", row: "front", position: "front",
    hp: 1300, atk: 220, def: 40, spd: 125,
    baseStats: { maxHp: 1300, atk: 220, def: 40, spd: 125, critRate: 0.05, critMultiplier: 1.5 },
    activeSkills: ["kaneki-predator", "kaneki-1000-7"], passiveSkillId: "kaneki-one-eye",
    attackType: "melee", deathPose: "cute-flop", rosterOrder: 0,
    asset: "assets/kaneki/idle.png", visualId: "kaneki",
    skillAnimationMap: { "kaneki-predator": "predator" },
    poseSequence: [
      { state: "landed", caption: "", duration: 350 },
      { state: "ready", caption: "", duration: 650 },
    ],
    animationTiming: {
      normalAttack: { approachMs: 420, chargeMs: 220, impactMs: 300, totalMs: 550, returnMs: 420 },
      predator: { launchMs: 400, strikeMs: 1050, retreatMs: 450, impactMs: 900 },
      thousandSevenMs: 1000,
    },
    animations: {
      idle: { type: "frames", frames: { idle: "assets/kaneki/idle.png" } },
      fall: { type: "frames", frames: {
        falling: "assets/kaneki/landing_01.png",
        landing: "assets/kaneki/landing_02.png",
      }, durationsMs: [650, 420], loop: false },
      pose: { type: "frames", frames: {
        landed: "assets/kaneki/landing_02.png",
        ready: "assets/kaneki/idle.png",
      } },
      run: { type: "frames", frames: {
        run_01: "assets/kaneki/run_01.png",
        run_02: "assets/kaneki/run_02.png",
      }, durationsMs: [120, 120], loop: true },
      meleeAttack: { type: "frames", frames: {
        charge: "assets/kaneki/attack_01.png",
        punch: "assets/kaneki/attack_02.png",
      }, durationsMs: [220, 330], loop: false },
      predator: { type: "frames", frames: {
        launch: "assets/kaneki/predator_01.png",
        strike: "assets/kaneki/predator_02.png",
        retreat: "assets/kaneki/predator_03.png",
      }, durationsMs: [400, 1050, 450], loop: false },
      thousandSeven: { type: "frames", frames: { burst: "assets/kaneki/thousand_seven.png" } },
      death: { type: "frames", frames: { down: "assets/kaneki/death.png" }, loop: false },
    },
  },
  {
    id: "tang", name: "唐僧", team: "ally", role: "召唤师", row: "back", position: "back",
    hp: 1100, atk: 300, def: 50, spd: 10,
    baseStats: { maxHp: 1100, atk: 300, def: 50, spd: 10, critRate: 0.05, critMultiplier: 1.5 },
    activeSkills: ["journey-west"], passiveSkillId: "tang-flesh", attackType: "magic",
    asset: "assets/tang/tang_idle.png", rosterOrder: 0,
    skillAnimationMap: { "journey-west": "skill1", "tang-meditation-strike": "skill1" },
    poseSequence: [{ state: "landed", caption: "", duration: 450 }, { state: "ready", caption: "", duration: 750 }],
    animations: {
      idle: { type: "frames", frames: { idle: "assets/tang/tang_idle.png" } },
      fall: { type: "frames", frames: { landing: "assets/tang/tang_landing.png" }, durationsMs: [700] },
      pose: { type: "frames", frames: { landed: "assets/tang/tang_landing.png", ready: "assets/tang/tang_idle.png" } },
      meditate: { type: "frames", frames: { sit: "assets/tang/tang_meditate.png" } },
      skill1: { type: "frames", frames: { cast: "assets/tang/tang_skill1.png" }, durationsMs: [650] },
      death: { type: "frames", frames: { down: "assets/tang/tang_death.png" } },
    },
  },
];

export const RECRUIT_CHARACTERS = [
  MAHORAGA_ALLY,
  {
    ...GUN_DEVIL, id: "gun-devil-ally", name: "枪之恶魔", team: "ally", role: "正式队员",
    recruitOnly: true, row: "back", position: "back", hp: 3300, atk: 600, def: 140, spd: 220,
    baseStats: { maxHp: 3300, atk: 600, def: 140, spd: 220, critRate: .05, critMultiplier: 1.5 },
    activeSkills: ["gun-devil-charged-shot"], passiveSkillId: "gun-devil-ally-bleed",
  },
  {
    id: "gojo", name: "五条悟", team: "ally", role: "正式队员", recruitOnly: true,
    row: "back", position: "back", hp: 3500, atk: 700, def: 200, spd: 200,
    baseStats: { maxHp: 3500, atk: 700, def: 200, spd: 200, critRate: .05, critMultiplier: 1.5 },
    activeSkills: ["gojo-hollow"], passiveSkillId: "gojo-infinity", attackType: "magic",
    asset: "assets/gojo/idle.png", visualId: "gojo", attackAnimation: "normalAttack",
    skillAnimationMap: { "gojo-hollow": "skill1" },
    animations: {
      idle: { type: "frames", frames: { idle: "assets/gojo/idle.png" } },
      normalAttack: { type: "frames", frames: { attack: "assets/gojo/normal-attack.png" } },
      skill1: { type: "frames", frames: { cast: "assets/gojo/skill-1.png" } },
      domainIdle: { type: "frames", frames: { idle: "assets/gojo/domain-idle.png" } },
      domainNormalAttack: { type: "frames", frames: { attack: "assets/gojo/domain-normal-attack.png" } },
      domainSkill: { type: "frames", frames: { cast: "assets/gojo/domain-skill.png" } },
    },
  },
];
export const PLAYABLE_CHARACTERS = [...STARTING_CHARACTERS, ...RECRUIT_CHARACTERS];

// Elite combat definitions are data-driven; campaign.js chooses one once when an elite node is entered.
export const ELITE_ENEMY_DATA = [
  {
    id: "mahito", name: "真人", type: "elite", role: "咒灵", row: "front", position: "front",
    hp: 1100, atk: 70, def: 50, spd: 60, critChance: 0.05, critMultiplier: 1.5,
    asset: "assets/elites/mahito_idle.png", elitePassiveId: "mahito-domain",
    animations: {
      idle: { type: "frames", frames: { idle: "assets/elites/mahito_idle.png" } },
      domain: { type: "frames", frames: { domain: "assets/elites/mahito_domain.png" } },
    },
  },
  {
    id: "bomb-demon", name: "炸弹恶魔", type: "elite", role: "爆破恶魔", row: "front", position: "front",
    hp: 900, atk: 150, def: 40, spd: 100, critChance: 0.05, critMultiplier: 1.5,
    asset: "assets/elites/bomb_demon_idle.png", activeSkills: ["bomb-demon-boom"], escapeAsset: "assets/elites/bomb_demon_escape.png",
    skillAnimationMap: { "bomb-demon-boom": "boom" },
    animations: {
      idle: { type: "frames", frames: { idle: "assets/elites/bomb_demon_idle.png" } },
      boom: { type: "frames", frames: {
        raise: "assets/elites/bomb_demon_boom.png",
        launch: "assets/elites/bomb_demon_boom.png",
      }, durationsMs: [900, 300], loop: false },
      death: { type: "frames", frames: { escape: "assets/elites/bomb_demon_escape.png" } },
    },
  },
  {
    id: "swamp-giant", name: "沼气巨人", type: "elite", stageId: 1, role: "毒气巨人", row: "front", position: "front",
    hp: 1300, atk: 80, def: 60, spd: 30, attackType: "melee", visualId: "swamp-giant",
    asset: "assets/elites/swamp_giant_idle.png", activeSkills: ["swamp-poison-flask"],
    projectileAsset: "assets/elites/swamp_giant_flask.png", skillAnimationMap: { "swamp-poison-flask": "poisonThrow" },
    animations: {
      idle: { type: "frames", frames: { idle: "assets/elites/swamp_giant_idle.png" } },
      poisonThrow: { type: "frames", frames: { raise: "assets/elites/swamp_giant_throw_1.png",
        release: "assets/elites/swamp_giant_throw_2.png" }, loop: false },
      death: { type: "frames", frames: { down: "assets/elites/swamp_giant_death.png" } },
    },
  },
  {
    id: "eternity-devil", name: "永恒恶魔", type: "elite", stageId: 1, role: "永恒恶魔", row: "front", position: "front",
    hp: 1900, atk: 40, def: 50, spd: 20, attackType: "melee", visualId: "eternity-devil",
    asset: "assets/elites/eternity_devil_idle.png",
    animations: { idle: { type: "frames", frames: { idle: "assets/elites/eternity_devil_idle.png" } } },
  },
  {
    id: "toji", name: "伏黑甚尔", type: "elite", stageId: 2, role: "术师杀手", row: "front", position: "front",
    hp: 2600, atk: 360, def: 120, spd: 220, critChance: 0.05, critMultiplier: 1.5,
    asset: "assets/stage2-enemies/toji/idle.png", elitePassiveId: "toji-heavenly-restriction", attackType: "melee",
    animations: {
      idle: { type: "frames", frames: { idle: "assets/stage2-enemies/toji/idle.png" } },
      meleeAttack: { type: "frames", frames: { punch_1: "assets/stage2-enemies/toji/punch_1.png", punch_2: "assets/stage2-enemies/toji/punch_2.png" }, impactFrames: ["punch_1", "punch_2"] },
    },
  },
  { id: "might-guy", name: "迈特凯", type: "elite", stageId: 2, role: "苍蓝野兽", row: "front", position: "front",
    hp: 2800, atk: 320, def: 140, spd: 300, attackType: "melee", elitePassiveId: "might-guy-speed",
    asset: "assets/stage2-enemies/might-guy/idle.png",
    animations: { idle: { type: "frames", frames: { idle: "assets/stage2-enemies/might-guy/idle.png" } },
      meleeAttack: { type: "frames", frames: { attack: "assets/stage2-enemies/might-guy/attack.png" }, impactFrames: ["attack"] },
      speedBoost: { type: "frames", frames: { cast: "assets/stage2-enemies/might-guy/speed-boost.png" } },
      nightIdle: { type: "frames", frames: { idle: "assets/stage2-enemies/might-guy/night-idle.png" } },
      nightPassive: { type: "frames", frames: { cast: "assets/stage2-enemies/might-guy/night-passive.png" } },
      nightReady: { type: "frames", frames: { ready: "assets/stage2-enemies/might-guy/night-ready.png" } },
      nightStrike: { type: "frames", frames: {
        strike_1: "assets/stage2-enemies/might-guy/night-strike-1.png",
        strike_2: "assets/stage2-enemies/might-guy/night-strike-2.png",
        strike_3: "assets/stage2-enemies/might-guy/night-strike-3.png",
      } } } },
  {
    id: "kira", name: "吉良吉影", type: "elite", stageId: 2, role: "杀手皇后", row: "back", position: "back",
    hp: 2700, atk: 450, def: 120, spd: 100, critChance: 0.05, critMultiplier: 1.5,
    asset: "assets/stage2-enemies/kira/idle.png", elitePassiveId: "killer-queen", attackType: "ranged",
    activeSkills: ["bites-the-dust"], skillAnimationMap: { "bites-the-dust": "skill1" },
    animations: {
      idle: { type: "frames", frames: { idle: "assets/stage2-enemies/kira/idle.png" } },
      meleeAttack: { type: "frames", frames: { punch_1: "assets/stage2-enemies/kira/punch_1.png", stand: "assets/stage2-enemies/kira/punch_2.png" } },
      skill1: { type: "frames", frames: { cast: "assets/stage2-enemies/kira/skill1.png" }, loop: false },
    },
  },
  {
    id: "armored-titan", name: "铠之巨人", type: "elite", stageId: 2, eliteEncounterId: "titan-duo",
    role: "铠甲巨人", row: "front", position: "front",
    hp: 3000, atk: 280, def: 180, spd: 40, critChance: 0.05, critMultiplier: 1.5,
    asset: "assets/stage2-enemies/armored-titan.png", attackType: "melee",
    activeSkills: ["reiner-sat-down"],
    animations: { idle: { type: "frames", frames: { idle: "assets/stage2-enemies/armored-titan.png" } }, skill1: { type: "frames", frames: { hold: "assets/stage2-enemies/armored-titan-skill.png" } } },
  },
  {
    id: "colossal-titan", name: "超大型巨人", type: "elite", stageId: 2, eliteEncounterId: "titan-duo",
    role: "超大型巨人", row: "back", position: "back",
    hp: 2800, atk: 0, def: 110, spd: 1, critChance: 0.05, critMultiplier: 1.5,
    asset: "assets/stage2-enemies/colossal-titan.png", attackType: "melee", smokeAsset: "assets/stage2-enemies/colossal-smoke.png",
    periodicPassive: { id: "colossal-steam-wave", name: "蒸汽波", everyRounds: 4, allyDamage: 300, armoredDamage: 100, onlyPeriodicActions: true },
  },
  { id: "shin", name: "心", type: "elite", stageId: 3, eliteEncounterId: "shin-noi", team: "enemy",
    role: "精英", row: "front", position: "front", hp: 2500, atk: 700, def: 160, spd: 120,
    attackType: "melee", asset: "assets/stage3-elites/shin_idle.png", visualId: "shin", activeSkills: ["shin-strike"],
    projectileAsset: "assets/stage3-elites/shin_hammer.png", skillAnimationMap: { "shin-strike": "hammerThrow" },
    animations: {
      idle: { type: "frames", frames: { idle: "assets/stage3-elites/shin_idle.png" } },
      run: { type: "frames", frames: { step: "assets/stage3-elites/shin_idle.png" } },
      meleeAttack: { type: "frames", frames: { punch: "assets/stage3-elites/shin_punch.png" }, impactFrames: ["punch"] },
      hammerThrow: { type: "frames", frames: { charge: "assets/stage3-elites/shin_skill_1.png", throw: "assets/stage3-elites/shin_skill_2.png" } },
      fallen: { type: "frames", frames: { down: "assets/stage3-elites/shin_fallen.png" } },
    },
    extraPassiveSkillIds: ["stage3-resurrection"] },
  { id: "noi", name: "能井", type: "elite", stageId: 3, eliteEncounterId: "shin-noi", team: "enemy",
    role: "精英", row: "front", position: "front", hp: 3000, atk: 360, def: 160, spd: 100,
    attackType: "melee", asset: "assets/stage3-elites/noi_idle.png", visualId: "noi", activeSkills: ["noi-heal"],
    animations: {
      idle: { type: "frames", frames: { idle: "assets/stage3-elites/noi_idle.png" } },
      run: { type: "frames", frames: { step: "assets/stage3-elites/noi_idle.png" } },
      meleeAttack: { type: "frames", frames: { punch: "assets/stage3-elites/noi_punch.png" }, impactFrames: ["punch"] },
      heal: { type: "frames", frames: { cast: "assets/stage3-elites/noi_heal.png" } },
      fallen: { type: "frames", frames: { down: "assets/stage3-elites/noi_fallen.png" } },
    },
    extraPassiveSkillIds: ["stage3-resurrection"] },
  { id: "falling-devil", name: "下落恶魔", type: "elite", stageId: 3, team: "enemy",
    role: "机制型精英", row: "back", position: "back", hp: 6300, atk: 300, def: 180, spd: 140,
    attackType: "ranged", attackAnimation: "magicAttack", asset: "assets/stage3-elites/falling/idle.png", visualId: "falling-devil",
    extraPassiveSkillIds: ["falling-gravity-domain", "falling-weightlessness", "falling-main-course"],
    gravityCircleAsset: "assets/stage3-elites/falling/gravity-circle.png",
    dishAsset: "assets/stage3-elites/falling/dish.png",
    animations: {
      idle: { type: "frames", frames: { idle: "assets/stage3-elites/falling/idle.png" } },
      magicAttack: { type: "frames", frames: { attack: "assets/stage3-elites/falling/attack.png" } },
      gravity: { type: "frames", frames: { charge: "assets/stage3-elites/falling/gravity-charge.png",
        release: "assets/stage3-elites/falling/gravity-release.png" } },
      execution: { type: "frames", frames: { cast: "assets/stage3-elites/falling/execution.png" } },
      death: { type: "frames", frames: { down: "assets/stage3-elites/falling/death.png" } },
    } },
  { id: "gold-king", name: "金角大王", type: "elite", stageId: 3, eliteEncounterId: "gold-silver-kings", team: "enemy",
    role: "精英", row: "back", position: "back", hp: 2700, atk: 250, def: 210, spd: 100,
    attackType: "ranged", attackAnimation: "magicAttack", asset: "assets/stage3-elites/gold-silver/gold-idle.png", visualId: "gold-king",
    activeSkills: ["gold-king-gourd"], extraPassiveSkillIds: ["gold-king-burn"],
    projectileAsset: "assets/stage3-elites/gold-silver/gourd.png",
    skillAnimationMap: { "gold-king-gourd": "skill1" },
    animations: { idle: { type: "frames", frames: { idle: "assets/stage3-elites/gold-silver/gold-idle.png" } },
      magicAttack: { type: "frames", frames: { attack: "assets/stage3-elites/gold-silver/gold-attack.png" } },
      skill1: { type: "frames", frames: { cast: "assets/stage3-elites/gold-silver/gold-skill.png" } } } },
  { id: "silver-king", name: "银角大王", type: "elite", stageId: 3, eliteEncounterId: "gold-silver-kings", team: "enemy",
    role: "精英", row: "back", position: "back", hp: 2300, atk: 280, def: 180, spd: 100,
    attackType: "ranged", attackAnimation: "magicAttack", asset: "assets/stage3-elites/gold-silver/silver-idle.png", visualId: "silver-king",
    extraPassiveSkillIds: ["silver-king-bottle", "silver-king-stun"],
    projectileAsset: "assets/stage3-elites/gold-silver/bottle.png",
    animations: { idle: { type: "frames", frames: { idle: "assets/stage3-elites/gold-silver/silver-idle.png" } },
      magicAttack: { type: "frames", frames: { attack: "assets/stage3-elites/gold-silver/silver-skill.png" } },
      bottleThrow: { type: "frames", frames: { cast: "assets/stage3-elites/gold-silver/silver-throw.png" } } } },
  { id: "aging-devil", name: "衰老恶魔", type: "elite", stageId: 3, team: "enemy",
    role: "机制型精英", row: "back", position: "back", hp: 5000, atk: 300, def: 160, spd: 120,
    attackType: "ranged", attackAnimation: "magicAttack", asset: "assets/stage3-elites/aging/idle.png", visualId: "aging-devil",
    battleBackground: "assets/stage3-elites/aging/background.png",
    passiveEffectAsset: "assets/stage3-elites/aging/passive-effect.png",
    extraPassiveSkillIds: ["aging-skill-suppression", "aging-choice"],
    animations: { idle: { type: "frames", frames: { idle: "assets/stage3-elites/aging/idle.png" } },
      magicAttack: { type: "frames", frames: { attack: "assets/stage3-elites/aging/attack.png" } },
      agingPassive: { type: "frames", frames: { cast: "assets/stage3-elites/aging/passive.png" } } } },
];

export const STAGE_TWO_BOSS_DATA = Object.freeze({
  id: "boros", name: "波罗斯", type: "boss", team: "enemy", stageId: 2, role: "龙级灾难", row: "front", position: "front",
  hp: 5000, atk: 550, def: 210, spd: 150, critChance: 0.05, critMultiplier: 1.5,
  asset: "assets/stage2-enemies/boros/stage1.png", visualId: "boros", attackType: "ranged", passiveSkillId: "boros-cosmic-overlord",
  phaseSkills: { 2: "boros-meteor-burst", 3: "boros-collapsing-star" },
  phaseAssets: {
    1: "assets/stage2-enemies/boros/stage1.png",
    2: "assets/stage2-enemies/boros/stage2.png",
    3: "assets/stage2-enemies/boros/stage3.png",
  },
  phaseIdleAnimations: { 1: "idle", 2: "phase2Idle", 3: "phase3Idle" },
  skillAnimationMap: { "boros-meteor-burst": "meteor", "boros-collapsing-star": "cannon" },
  skillVisualTimelines: {
    meteor: { takeoffMs: 520, dashMs: 500, slamMs: 520, returnMs: 380, impactMs: 1270, effect: "assets/stage2-enemies/boros/meteor_slam.png" },
    cannon: { chargeMs: 400, beamMs: 1100, impactMs: 900, totalMs: 1500,
      headAnchor: { x: .3, y: .5 }, effect: "assets/stage2-enemies/boros/cannon_beam.png" },
  },
  animations: {
    idle: { type: "frames", frames: { stage1: "assets/stage2-enemies/boros/stage1.png" } },
    meleeAttack: { type: "frames", frames: { windup: "assets/stage2-enemies/boros/punch_windup.png", punch: "assets/stage2-enemies/boros/punch.png" } },
    phase2Idle: { type: "frames", frames: { stage2: "assets/stage2-enemies/boros/stage2.png" } },
    phase3Idle: { type: "frames", frames: { stage3: "assets/stage2-enemies/boros/stage3.png" } },
    meteor: { type: "frames", frames: {
      fly: "assets/stage2-enemies/boros/meteor_fly.png",
      dash: "assets/stage2-enemies/boros/meteor_dash.png",
    } },
    cannon: { type: "frames", frames: { charge: "assets/stage2-enemies/boros/cannon_charge.png" } },
  },
});

// Stage-three presentation is independent of combat stats and route scaling.
export const STAGE_THREE_BOSS_DATA = Object.freeze({
  id: "makima", name: "玛奇玛", type: "boss", team: "enemy", role: "支配恶魔",
  row: "back", position: "back", hp: 3200, atk: 88, def: 140, spd: 160,
  attackType: "ranged", asset: "assets/stage3-enemies/makima_hover_idle.png", visualId: "makima", stageThreeKind: "makima",
  attackAnimation: "hoverAttack",
  animations: {
    idle: { type: "frames", frames: { hover: "assets/stage3-enemies/makima_hover_idle.png" } },
    hoverAttack: { type: "frames", frames: { cast: "assets/stage3-enemies/makima_hover_attack.png" } },
    landing: { type: "frames", frames: { land: "assets/stage3-enemies/makima_landing.png" } },
    groundIdle: { type: "frames", frames: { stand: "assets/stage3-enemies/makima_ground_idle.png" } },
    groundAttack: { type: "frames", frames: { strike: "assets/stage3-enemies/makima_ground_attack.png" } },
  },
  summonAuraAsset: "assets/effects/makima_summon_circle.png",
  extraPassiveSkillIds: ["makima-weapons", "makima-control", "makima-angel", "makima-bang"],
});

export const STAGE_THREE_MINIONS = Object.freeze({
  "makima-bomb": { id: "makima-bomb", name: "炸弹恶魔", team: "enemy", row: "front", position: "front",
    hp: 1600, atk: 300, def: 135, spd: 130, attackType: "melee", stageThreeMinion: true,
    asset: "assets/stage3-enemies/makima_bomb_idle.png", visualId: "makima-bomb", activeSkills: ["bomb-demon-boom"],
    skillAnimationMap: { "bomb-demon-boom": "boom" },
    animations: { idle: { type: "frames", frames: { idle: "assets/stage3-enemies/makima_bomb_idle.png" } },
      boom: { type: "frames", frames: { raise: "assets/stage3-enemies/makima_bomb_boom.png",
        launch: "assets/stage3-enemies/makima_bomb_boom.png" }, durationsMs: [900, 300], loop: false } } },
  "flamethrower-devil": { id: "flamethrower-devil", name: "喷火器恶魔", team: "enemy", row: "front", position: "front",
    hp: 2200, atk: 120, def: 135, spd: 100, attackType: "melee", stageThreeMinion: true, stageThreeKind: "burn",
    asset: "assets/stage3-enemies/flamethrower_idle.png", visualId: "flamethrower-devil",
    extraPassiveSkillIds: ["stage3-burn"] },
  "katana-devil": { id: "katana-devil", name: "刀之恶魔", team: "enemy", row: "front", position: "front",
    hp: 2100, atk: 200, def: 155, spd: 120, attackType: "melee", stageThreeMinion: true, stageThreeKind: "bleed",
    asset: "assets/stage3-enemies/katana_idle.png", visualId: "katana-devil",
    extraPassiveSkillIds: ["stage3-bleed"] },
  quanxi: { id: "quanxi", name: "光熙", team: "enemy", row: "front", position: "front",
    hp: 2100, atk: 450, def: 105, spd: 300, attackType: "melee", stageThreeMinion: true, stageThreeKind: "quanxi",
    asset: "assets/stage3-enemies/quanxi_idle.png", visualId: "quanxi",
    animations: { meleeAttack: { type: "frames", frames: {
      flash: "assets/stage3-enemies/quanxi_flash.png", strike: "assets/stage3-enemies/quanxi_attack.png",
    } } },
    extraPassiveSkillIds: ["quanxi-finisher"] },
});

// Encounter definitions scale the existing enemy templates without changing
// their base character data. Normal battles select the front-row appearance separately.
export const CAMPAIGN_BATTLES = [
  { number: 1, type: "normal", title: "风车原野", location: "风车原野", description: "击退拦路的敌人。", enemies: ["guard"], enemyNames: { guard: "巨人" } },
  { number: 2, type: "normal", title: "溪谷小径", location: "溪谷小径", description: "穿过溪谷，继续前进。", enemies: ["mage"], enemyNames: { mage: "小法师" } },
  { number: 3, type: "normal-hard", title: "古木关隘", location: "古木关隘", description: "更强的敌人守着关口。", enemies: ["guard", "mage"], enemyNames: { guard: "巨人", mage: "小法师" } },
  { number: 5, type: "boss", title: "迪达拉", location: "迪达拉的艺术现场", description: "击败迪达拉，完成第一大关。", enemies: ["guard"], enemyNames: { guard: "迪达拉" }, enemyBaseStats: { guard: { hp: 1550, atk: 130, def: 40, spd: 75 } }, enemyMechanics: { guard: { c0DamagePerRound: 70 } } },
];

export const ADVENTURE_EVENTS = [
  { id: "spring", title: "山泉歇脚处", description: "清凉的泉水可以恢复体力。", effect: "heal", amount: 260, effectText: "恢复 260 点生命（不超过生命上限）。" },
  { id: "scroll", title: "旅人留下的卷轴", description: "卷轴记载着一招临时强化术。", effect: "attack", multiplier: 1.25, effectText: "下一场战斗攻击力提高 25%。" },
  { id: "thorn", title: "荆棘密林", description: "穿越时受了些轻伤。", effect: "damage", amount: 140, effectText: "失去 140 点生命，生命至少保留 1 点。" },
];
