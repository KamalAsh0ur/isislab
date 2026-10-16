export const generateId = (prefix?: string) => {
  const rand = Math.random().toString(36).substring(2, 9);
  return prefix ? `${prefix}-${rand}` : rand;
};
