/** "Kit", "Kit and Lou", "Kit, Lou and Noor". */
export const names = (list: string[]): string => (list.length < 3 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
