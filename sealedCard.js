import { TREASURE_DATA } from "./skills.js";

// The fourth source intentionally has no production mapping until its boss is specified.
export const SEALED_LIMB_SOURCES = Object.freeze({
  night_guy: "夜凯", yoru: "战争恶魔·夜", arima: "有马贵将",
});

export function activateSealedCard(campaign) {
  const collection = campaign?.sealedCard;
  if (!collection || collection.powered || !collection.headOwnerId || collection.limbs.length < 4) return false;
  const wearer = campaign.partyStates?.[collection.headOwnerId];
  if (!wearer) return false;
  collection.powered = true;
  wearer.permanentEffects ??= [];
  wearer.permanentEffects.push({ id: "card_power", name: TREASURE_DATA.card_power.name,
    description: TREASURE_DATA.card_power.description, sourceId: "sealed-card:awakening",
    sourceLabel: "神秘卡牌收集奖励", stageId: campaign.stageId });
  campaign.sealedCardMessage = "神秘力量涌入体内！";
  return true;
}

export function grantSealedLimb(campaign, sourceKey) {
  const collection = campaign?.sealedCard;
  if (!collection || !Object.hasOwn(SEALED_LIMB_SOURCES, sourceKey) || collection.limbs.includes(sourceKey)) return false;
  const wearer = campaign.partyStates?.[collection.cardOwnerId];
  if (!wearer) return false;
  collection.limbs.push(sourceKey);
  wearer.atk += 20;
  wearer.def += 20;
  wearer.permanentEffects ??= [];
  wearer.permanentEffects.push({ id: "sealed_limb", name: TREASURE_DATA.sealed_limb.name,
    description: TREASURE_DATA.sealed_limb.description, sourceId: `sealed-card:${sourceKey}`,
    sourceLabel: `${SEALED_LIMB_SOURCES[sourceKey]}挑战奖励`, stageId: campaign.stageId,
    acquisitionCount: collection.limbs.length, atk: 20, def: 20 });
  campaign.sealedCardMessage = `获得被封印的四肢（${collection.limbs.length}/4）。`;
  activateSealedCard(campaign);
  return true;
}
