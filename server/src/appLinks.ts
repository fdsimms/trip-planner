/**
 * Which links open the iPhone app when somebody has it, which Apple reads from this address when the app is installed. The rest of the address is after a #:
 * a trip, someone's own link, the group's and the one in a sign-in email (phone/links.ts). Connecting Claude stays in the browser, where Claude is waiting for
 * the answer. The first part is the owner's team at Apple, which every app says here in public.
 */
export const APP_ID = "4L5S4WA628.com.fdsimms.wanderment";
export const appLinks = {
  applinks: { details: [{ appIDs: [APP_ID], components: ["t", "p", "g", "in"].map((page) => ({ "/": "/", "#": `/${page}/*` })) }] },
};
