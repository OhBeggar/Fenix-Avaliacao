export function calculateExample(commitment, posture, technique) {
  const hundredths = Math.round(commitment * 10)
    + 3 * Math.round(posture * 10)
    + 6 * Math.round(technique * 10);
  return { weighted: hundredths / 100, final: Math.round(hundredths / 10) / 10 };
}

export const simulatorWeights = [10, 30, 60];

export function getSimulatedPanel(total, favorable) {
  const majority = total === 0 ? null : Math.floor(total / 2) + 1;
  return { majority, hasMajority: majority === null ? null : favorable >= majority };
}
