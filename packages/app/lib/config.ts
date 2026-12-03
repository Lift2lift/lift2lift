/**
 * Lift2Lift is for college students: any well-formed .edu email can sign up
 * (subdomains like @cs.colorado.edu count). The database enforces the same
 * rule (is_school_email); it also allows a few test domains, which the app
 * doesn't need to know about. The user's school comes from the server
 * (my_school), so new schools need no app update.
 */
const EDU_DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+edu$/;

export function isSchoolEmail(email: string) {
  const parts = email.trim().toLowerCase().split('@');
  if (parts.length !== 2 || !parts[0]) return false;
  return EDU_DOMAIN.test(parts[1]);
}

export const SCHOOL_EMAIL_ERROR = 'Lift2Lift is for college students. Use your school email (it ends in .edu).';

/** Shown where a member's school is unknown (an .edu we don't have a row for yet). */
export const GENERIC_SCHOOL_LABEL = 'College student';

export const MIN_PASSWORD_LENGTH = 8;

export const GEAR_OPTIONS = ['Skis and boards fit', 'Roof box / rack', 'Boards only', 'Small bags only'];

/** Public website. The privacy policy and terms live at /privacy and /terms (App Store Connect needs the privacy URL). */
export const SITE_URL = 'https://www.lift2lift.net';

/**
 * Where people (and App Review) reach a human. Shown in the privacy policy,
 * terms, and Account → Help. REPLACE before submitting to the App Store.
 */
export const SUPPORT_EMAIL = 'team@lift2lift.net';
