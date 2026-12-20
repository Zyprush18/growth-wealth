export const motionTokens = {
  fast: 0.12,
  base: 0.18,
  balance: 0.9,
  digitStep: 0.13,
  balanceDown: 0.2,
  delta: 1.3,
  row: 0.35,
  reveal: 0.65,
  sheet: 0.26,
  easeOut: [0.16, 1, 0.3, 1] as [number, number, number, number],
  springPress: { type: 'spring', stiffness: 400, damping: 30 } as const,
  springSheet: { type: 'spring', stiffness: 320, damping: 34 } as const,
};
