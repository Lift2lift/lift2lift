export type Session = {
  userId: string;
  email: string;
  name: string;
};

export type Resort = {
  id: string;
  name: string;
  region: string;
  driveMinutes: number;
  /** Estimated from Boulder. Generic display only; never a specific ride's gas cap. */
  roundTripMiles: number;
  lat: number;
  lon: number;
};

/** A ride as it appears on the board (from the `ride_board` view). */
/** round_trip: up at departAt, back at returnAt · to_mountain / from_mountain: one way at departAt */
export type TripType = 'round_trip' | 'to_mountain' | 'from_mountain';
/** A leg of a trip: up to the mountain or back down. */
export type Leg = 'to' | 'from';
/** What a passenger booked on a round trip. One-way rides are always 'both'. */
export type SeatLegs = 'both' | 'to' | 'from';

export type BoardRide = {
  id: string;
  driverId: string;
  driverName: string;
  resortId: string;
  departAt: string; // ISO timestamp
  leaveFrom: string;
  /** Where a from_mountain ride drops people off in town ('' if not set, or for older rides). */
  dropOff?: string;
  /** Driving miles, one way, between the town end and the mountain (from the route quote). Null on older rides. */
  oneWayMiles?: number | null;
  seatsTotal: number;
  gasPerRider: number;
  gear: string;
  notes: string;
  seatsTaken: number;
  riderIds: string[];
  riderNames: string[];
  rideDate: string; // YYYY-MM-DD, Mountain Time
  gasCap: number; // legal max for the whole trip, dollars
  driverVerified: boolean; // ID verified + insurance on file
  driverAvatarUrl: string | null;
  driverGender: Gender | null;
  riderAvatarUrls: (string | null)[];
  riderGenders: (Gender | null)[];
  driverDrivingAvg: number | null;
  driverExperienceAvg: number | null;
  driverReviewCount: number;
  tripType: TripType;
  returnAt: string | null;
  /** Where to meet at the mountain for the ride back (round trips). */
  returnMeet: string;
  seatsTakenTo: number;
  seatsTakenFrom: number;
  riderLegs: SeatLegs[];
  /** Posted to a community: only its members (and people already booked) see it. */
  communityId: string | null;
  communityName: string | null;
  /** Requests waiting on the driver. They hold seats (counted in seatsTaken) but aren't in riderIds yet. */
  seatsPending: number;
  /** The club event this ride goes to, if any. */
  eventId: string | null;
  eventTitle: string | null;
  /** Your seat on this ride, if you have one: a request ('pending') or a booking the driver confirmed. */
  myStatus: SeatStatus | null;
  myLegs: SeatLegs | null;
};

/** A seat starts as a request; the driver confirms it (or denies it, and it's gone). */
export type SeatStatus = 'pending' | 'confirmed';

/** Someone asking for a seat on a ride you're driving. */
export type SeatRequest = Person & {
  legs: SeatLegs;
  requestedAt: string;
  /** Requests run out 2 hours before the first leg they cover. */
  expiresAt: string;
  /** Their average rating as a passenger, if anyone has reviewed them. */
  rating: number | null;
  reviewCount: number;
};

export type Person = { id: string; name: string; avatarUrl: string | null; gender: Gender | null };

/** A trip in Your Rides: one I'm driving, have a seat on, or have asked to join. */
export type Trip = {
  id: string;
  role: 'driver' | 'passenger';
  myLegs: SeatLegs | null;
  /** Passengers only. While 'pending', contact, passengers and check-ins are empty. */
  myStatus: SeatStatus | null;
  /** A pending request's deadline. */
  expiresAt: string | null;
  resortId: string;
  tripType: TripType;
  departAt: string;
  returnAt: string | null;
  leaveFrom: string;
  returnMeet: string;
  /** from_mountain rides: where the driver drops people off in town. */
  dropOff?: string;
  oneWayMiles?: number | null;
  seatsTotal: number;
  gasPerRider: number;
  contact: string;
  driver: Person;
  passengers: (Person & { legs: SeatLegs })[];
  /** Driver only: requests waiting on your answer. */
  requests: SeatRequest[];
  checkins: { leg: Leg; riderId: string; riderConfirmedAt: string | null; driverStatus: 'picked_up' | 'no_show' | null }[];
};

/** kind 'update' is a line the app posts when the driver changes or cancels the ride. */
export type ChatMessage = { id: string; rideId: string; senderId: string; body: string; createdAt: string; kind: 'chat' | 'update' };

/* ---------- Friends ---------- */

export type FriendPerson = Person & { homeResortId?: string | null; schoolYear?: string | null; mutual?: boolean };
/** Where you stand with someone. */
export type FriendState = 'self' | 'friends' | 'sent' | 'received' | 'none';
export type MyFriends = { friends: FriendPerson[]; incoming: FriendPerson[]; outgoing: FriendPerson[] };
/** The friends shown on a profile, mutual ones first. */
export type ProfileFriends = { count: number; mutual: number; state: FriendState; friends: FriendPerson[] };

/** Averages about one person, split by role. */
export type RatingSummary = {
  drivingAvg: number | null;
  driverExperienceAvg: number | null;
  driverCount: number;
  passengerAvg: number | null;
  passengerCount: number;
};

export type Review = {
  id: string;
  /** What the person being reviewed was on that ride. */
  role: 'driver' | 'passenger';
  driving: number | null;
  experience: number;
  body: string;
  createdAt: string;
  resortId: string;
  reviewerId: string;
  reviewerName: string;
  reviewerAvatarUrl: string | null;
  reviewerGender: Gender | null;
};

/** A past ride the signed-in passenger can still review. */
export type PendingReview = {
  rideId: string;
  resortId: string;
  departAt: string;
  closesAt: string;
  people: { id: string; role: 'driver' | 'passenger'; name: string; avatarUrl: string | null; gender: Gender | null }[];
};

export type Gender = 'man' | 'woman' | 'nonbinary' | 'unspecified';
export type PromptKey = 'go_to_run' | 'aux' | 'apres_spot' | 'off_mountain';

/** Fields a person edits in profile setup. */
export type ProfileFields = {
  fullName: string;
  gender: Gender | null;
  discipline: 'ski' | 'snowboard' | 'both' | null;
  homeResortId: string | null;
  schoolYear: string;
  hometown: string;
  bio: string;
  instagram: string;
  interests: string[];
  prompts: Partial<Record<PromptKey, string>>;
};

/** A profile page: fields plus the photo, badges, stats and upcoming rides. */
export type ProfilePage = ProfileFields & {
  id: string;
  avatarUrl: string | null;
  memberSince: string;
  idVerified: boolean;
  driverVerified: boolean;
  profileComplete: boolean;
  ridesDriven: number;
  ridesTaken: number;
  upcoming: { id: string; resortId: string; departAt: string; seatsTotal: number; seatsTaken: number }[];
  /** You blocked this person. The profile shows only their name and an Unblock button. */
  blockedByMe: boolean;
  /** Their school's short name, if profile_page sends it (null = unknown school). */
  schoolShortName: string | null;
};

/* ---------- Safety: reports and blocks ---------- */

export type ReportKind = 'profile' | 'message' | 'review' | 'ride';
export type ReportReason = 'harassment' | 'hate' | 'sexual' | 'spam' | 'unsafe_driving' | 'fake_profile' | 'other';
export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'harassment', label: 'Harassment or bullying' },
  { id: 'hate', label: 'Hate speech or slurs' },
  { id: 'sexual', label: 'Sexual content or unwanted advances' },
  { id: 'unsafe_driving', label: 'Unsafe driving' },
  { id: 'fake_profile', label: 'Fake profile or not a student' },
  { id: 'spam', label: 'Spam or scam' },
  { id: 'other', label: 'Something else' },
];
export type BlockedPerson = Person & { blockedAt: string };

/** Documents drivers upload themselves. (The license is scanned in the ID check.) */
/** Stripe Identity: license scan + live selfie matched to the license photo. */
export type IdentityStatus = 'none' | 'pending' | 'processing' | 'verified' | 'requires_input' | 'canceled';

/** Where a driver is in verification: ID check + insurance photo. */
export type DriverVerification = {
  /** incomplete: a step is missing · submitted: can host · approved: checked by the team · rejected: needs fixing */
  status: 'incomplete' | 'submitted' | 'approved' | 'rejected';
  identity: IdentityStatus;
  /** Stripe's reason when the check needs another try, e.g. selfie_face_mismatch. */
  identityError: string | null;
  /** Name on the license, from the ID check. Shown only to the driver. */
  idName: string | null;
  /** Agreed to the selfie check (Colorado biometric consent). */
  consented: boolean;
  hasInsurance: boolean;
  insuranceStatus: 'none' | 'verified' | 'review' | 'requires_input';
  insuranceError: string | null;
  insurer: string | null;
  insuranceExpires: string | null;
  reviewNote: string | null;
};

export function canHost(v: DriverVerification | null) {
  return !!v && (v.status === 'submitted' || v.status === 'approved');
}

/** A photo picked on the device, ready to upload. */
export type PickedPhoto = {
  body: Blob | ArrayBuffer;
  contentType: string;
  ext: 'jpg' | 'png' | 'heic' | 'webp';
  previewUri: string;
};

/** Device features each app supplies: photo picking and opening Stripe's ID check. */
export interface DeviceServices {
  platform: 'web' | 'ios';
  /**
   * File chooser on web, camera or library on iOS. Null if cancelled.
   * `square` adds a crop step (move and zoom) and returns a square photo.
   */
  pickPhoto(options?: { square?: boolean }): Promise<PickedPhoto | null>;
  /** Opens Stripe's hosted ID check. On web this leaves the page; on iOS it resolves when the browser closes. */
  openIdentityCheck(url: string): Promise<void>;
  /** Where Google sends the browser back after sign-in: this page on the web, the app's address on iOS. */
  googleReturnTo(): string;
  /**
   * Opens Google's sign-in. On iOS it resolves with the result (`connected`, `denied` or `error`), or null
   * if the person closed it. On the web the page leaves; the result comes back with takeGoogleResult.
   */
  openGoogleSignIn(url: string, returnTo: string): Promise<string | null>;
  /** Web: the `google_calendar` result in this page's URL, removed from the URL once read. iOS: null. */
  takeGoogleResult(): string | null;
  /** Asks to allow notifications and returns this phone's push token, or null (web, or declined). */
  registerForPush(): Promise<{ token: string; platform: 'ios' | 'android' | 'web' } | null>;
  /** The app icon for the opening screen: require('../assets/icon.png') on iOS, { uri: '/logo.png' } on the web. */
  logo?: number | { uri: string };
  /** Small values saved on this device (localStorage on web, AsyncStorage on iOS). */
  getPref(key: string): Promise<string | null>;
  setPref(key: string, value: string): Promise<void>;
  /** Asks for location (while using the app) and returns where the person is, or null if they say no or it fails. */
  getLocation(): Promise<{ lat: number; lon: number } | null>;
}

export type NewRide = {
  resortId: string;
  tripType: TripType;
  departAt: string; // ISO timestamp
  returnAt: string | null; // round trips
  returnMeet: string;
  /** to_mountain / round_trip: the pickup (the server sets it from the quote). from_mountain: where to meet at the mountain. */
  leaveFrom: string;
  /** from_mountain only: where riders get dropped off in town (the server sets it from the quote). */
  dropOff: string;
  /**
   * The route quote for the town end (pickup, or drop-off for from_mountain). The server copies its miles
   * and label onto the ride. Null when editing a ride whose mountain, trip type and town end didn't change.
   */
  routeQuoteId: string | null;
  seatsTotal: number;
  gasPerRider: number;
  gear: string;
  notes: string;
  contact: string;
  /** null = everyone on Lift2Lift; otherwise only that community's members. */
  communityId: string | null;
  /** The club event this ride goes to (needs communityId to match), or null. */
  eventId: string | null;
};

/** A ride as the driver edits it, plus what's already booked. */
export type EditableRide = NewRide & { id: string; rideDate: string; riders: number; seatsTakenTo: number; seatsTakenFrom: number; oneWayMiles: number | null };

/* ---------- Schools, pickup spots and route miles ---------- */

/** The signed-in person's school, from their email. Null for an .edu we don't have a row for. */
export type School = { id: string; name: string; shortName: string };
/** A one-tap pickup / drop-off spot. schoolId null = a general Front Range spot. */
export type PickupSpot = { id: string; label: string; schoolId: string | null };
/** An address search result (Mapbox Search Box, through the place-search function). */
export type PlaceSuggestion = { id: string; name: string; address: string };
/** A place picked from search. The server keeps its location for 60 minutes under placeId; the app never sees coordinates. */
export type PlacePoint = { placeId: string; label: string };
/** Which end of the trip a quote is for: pickup (to_mountain / round_trip) or drop_off (from_mountain). */
export type TripEnd = 'pickup' | 'drop_off';
export type RouteQuoteRequest =
  | { resortId: string; tripEnd: TripEnd; pickupSpotId: string }
  | { resortId: string; tripEnd: TripEnd; placeId: string };
/** route-quote no longer has that searched place (they last 60 minutes): search again. */
export class PlaceGoneError extends Error {
  readonly placeGone = true;
}
/** Checks the marker, not instanceof, so it holds however the class gets transpiled. */
export function isPlaceGone(e: unknown): e is PlaceGoneError {
  return !!e && (e as { placeGone?: unknown }).placeGone === true;
}

/** Server-measured driving miles for one ride's town end. Good for 60 minutes; send quoteId with the ride. */
export type RouteQuote = { quoteId: string; oneWayMiles: number; label: string; expiresAt: string };

export type CommunityRole = 'admin' | 'member';

/** A community you're in, for the Communities tab. */
export type Community = {
  id: string;
  name: string;
  description: string;
  /** Signed link to the community's profile picture, or null. */
  photoUrl: string | null;
  /** The 9-character code. Admins only (null for members): admins send it out as an invite. Always null for a school community. */
  code: string | null;
  /** Set for a whole-school community: everyone with a confirmed email at that school is in it, and it has no code. */
  schoolId: string | null;
  role: CommunityRole;
  /** Shown in Popular communities. */
  listed: boolean;
  memberCount: number;
  upcomingRides: number;
  /** Requests to join waiting for an admin (0 for members). */
  pendingRequests: number;
  /** The soonest upcoming event, or null. */
  nextEvent: { id: string; title: string; startsAt: string; allDay: boolean } | null;
};

/** An event on a community's calendar. */
export type CommunityEvent = {
  id: string;
  communityId: string;
  title: string;
  description: string;
  location: string;
  resortId: string | null;
  startsAt: string; // ISO
  endsAt: string; // ISO
  allDay: boolean;
  source: 'manual' | 'ics';
  going: number;
  iAmIn: boolean;
  goingPeople: Person[];
  rideCount: number;
};
export type NewCommunityEvent = Pick<CommunityEvent, 'title' | 'description' | 'location' | 'resortId' | 'startsAt' | 'endsAt' | 'allDay'>;

/** A community in Popular communities, with where you stand. */
export type PopularCommunity = {
  id: string;
  name: string;
  description: string;
  photoUrl: string | null;
  memberCount: number;
  upcomingRides: number;
  myStatus: 'member' | 'requested' | 'none';
};

export type JoinRequest = Person & { requestedAt: string };

export type CommunityMember = Person & { role: CommunityRole; joinedAt: string };

/** One page of a community's members. `total` counts every match, not just this page. */
export type CommunityMemberPage = { total: number; members: CommunityMember[] };
export type CommunityMemberQuery = {
  /** Part of a name. */
  search?: string;
  /** Leave out for everyone. */
  role?: CommunityRole;
  offset?: number;
  /** Up to 100; 50 when left out. */
  limit?: number;
};

/**
 * What an invite link (or its QR code) points at, before the person taps Join:
 * the community, a brand-new code that still needs a name, or no match.
 */
export type CommunityInvite =
  | { status: 'ok'; id: string; name: string; photoUrl: string | null; memberCount: number; already: boolean }
  | { status: 'needs_setup' }
  | { status: 'not_found' };

/**
 * The admin card's view of a club calendar. `source` is null while someone has signed in with Google but
 * not picked a calendar yet (`googlePending`). Never holds a token.
 */
export type CommunityCalendar = {
  source: 'ics' | 'google' | null;
  icsUrl: string | null;
  googleCalendarName: string | null;
  /** The Google account signed in for this club, if any. */
  googleEmail: string | null;
  googlePending: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
};
export type GoogleCalendarChoice = { id: string; name: string; primary: boolean };

export type CommunityPage = {
  id: string;
  name: string;
  description: string;
  photoUrl: string | null;
  /** Admins only. Always null for a school community. */
  code: string | null;
  /** Set for a whole-school community (no code; members join by confirming their school email). */
  schoolId: string | null;
  listed: boolean;
  myRole: CommunityRole;
  memberCount: number;
  adminCount: number;
  /** Waiting requests to join (admins only; empty for members). */
  requests: JoinRequest[];
};

/**
 * After entering a code: joined (or already in), a brand-new code that needs a
 * name first ('needs_setup'), or no match.
 */
export type JoinCommunityResult =
  | { status: 'joined' | 'already'; id: string; name: string; role?: CommunityRole }
  | { status: 'needs_setup' }
  | { status: 'not_found' };

export type DayForecast = {
  date: string; // YYYY-MM-DD, Mountain Time
  hi: number; // °F
  lo: number; // °F
  snowIn: number; // inches of new snow
  precipPct: number; // max chance of precipitation that day
};

export type Forecast = {
  updatedAt: string;
  days: string[];
  byResort: Record<string, DayForecast[]>;
};

/** Everything the screens need from the backend. Supabase implements it in api.ts. */
export interface Api {
  getSession(): Promise<Session | null>;
  onAuthChange(listener: (session: Session | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  /** Web only: redirects the page to Google, then back here signed in. */
  signInWithGoogle(): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<{ needsVerification: boolean }>;
  verifySignup(email: string, code: string): Promise<void>;
  resendSignup(email: string): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  resetPassword(email: string, code: string, newPassword: string): Promise<void>;
  signOut(): Promise<void>;

  listRides(): Promise<BoardRide[]>;
  postRide(ride: NewRide): Promise<void>;
  cancelRide(rideId: string): Promise<void>;
  /**
   * Requests a seat; the driver gets a push to confirm or deny it. `acknowledgedNotice` must be true:
   * the rider tapped "Acknowledge and request" on the Colorado carpool notice.
   */
  claimSeat(rideId: string, legs: SeatLegs, acknowledgedNotice: boolean): Promise<void>;
  /** Driver only: say yes or no to a request. The rider gets a push either way. */
  respondToRequest(rideId: string, riderId: string, confirm: boolean): Promise<void>;
  /** Gives up your seat, or cancels your request. */
  leaveSeat(rideId: string): Promise<void>;
  removeRider(rideId: string, riderId: string): Promise<void>;
  rideContact(rideId: string): Promise<string | null>;
  /** Driver only: the ride as posted, for the edit form. Null if it's not yours or was cancelled. */
  rideForEdit(rideId: string): Promise<EditableRide | null>;
  /** Driver only. Riders on the ride get an update in the chat and a push. */
  updateRide(rideId: string, ride: NewRide): Promise<void>;

  myFriends(): Promise<MyFriends>;
  profileFriends(userId: string): Promise<ProfileFriends>;
  /** Sends a request, or accepts theirs if they already asked. */
  friendRequest(userId: string): Promise<'sent' | 'friends'>;
  respondFriend(userId: string, accept: boolean): Promise<void>;
  /** Unfriend, or cancel a request you sent. */
  removeFriend(userId: string): Promise<void>;
  searchPeople(query: string): Promise<FriendPerson[]>;

  getProfile(userId: string): Promise<ProfilePage | null>;
  /** Your own photo and gender, for the header's account button. */
  myPhoto(): Promise<{ avatarUrl: string | null; gender: Gender | null }>;

  getReviews(userId: string): Promise<{ summary: RatingSummary; reviews: Review[] }>;
  reviewsToWrite(): Promise<PendingReview[]>;
  submitReview(r: { rideId: string; revieweeId: string; experience: number; driving?: number | null; body?: string }): Promise<void>;
  updateProfile(fields: Partial<ProfileFields>): Promise<void>;
  /** Marks setup finished. Returns what's still missing: 'photo' | 'name' | 'gender' | 'interests'. */
  completeProfile(): Promise<string[]>;

  getDriverVerification(options?: { withPhotos?: boolean }): Promise<DriverVerification>;
  /** Reads the insurance card. The photo is never stored. */
  checkInsurance(card: PickedPhoto): Promise<DriverVerification>;
  giveBiometricConsent(): Promise<void>;
  /** Reads the license and matches the selfie to its photo. The result arrives in the response. */
  checkLicense(license: PickedPhoto, selfie: PickedPhoto): Promise<{ status: 'verified' | 'requires_input'; error?: string }>;
  /** Starts or resumes the Stripe ID check. Returns the hosted page to open, unless it's already processing or done. */
  startIdentityCheck(platform: DeviceServices['platform']): Promise<{ url?: string; status: 'pending' | 'processing' | 'verified' }>;

  getForecast(): Promise<Forecast>;

  /** Communities: clubs' private groups, joined with a 9-character code. */
  myCommunities(): Promise<Community[]>;
  joinCommunity(code: string): Promise<JoinCommunityResult>;
  /** A brand-new code: name the community and become its admin. */
  setupCommunity(code: string, name: string, description: string): Promise<JoinCommunityResult>;
  /** What an invite code points at, without joining. Wrong codes count toward the hourly limit. */
  communityInvite(code: string): Promise<CommunityInvite>;
  communityPage(communityId: string): Promise<CommunityPage>;
  /** Members only. Admins first, then the longest-standing members. */
  communityMembers(communityId: string, query?: CommunityMemberQuery): Promise<CommunityMemberPage>;
  /** Events overlapping the days fromDay..toDay (YYYY-MM-DD). */
  communityEvents(communityId: string, fromDay: string, toDay: string): Promise<CommunityEvent[]>;
  setEventRsvp(eventId: string, going: boolean): Promise<void>;
  /** Admins only. Returns the new event's id. */
  createCommunityEvent(communityId: string, event: NewCommunityEvent): Promise<string>;
  updateCommunityEvent(eventId: string, event: NewCommunityEvent): Promise<void>;
  cancelCommunityEvent(eventId: string): Promise<void>;
  /** Admins only: the club calendar link and how its last sync went, or null when none is set. */
  communityCalendar(communityId: string): Promise<CommunityCalendar | null>;
  /** Admins only. A null or empty link disconnects the calendar. Rejects for a link that isn't Google, Outlook or iCloud. */
  setCommunityCalendar(communityId: string, url: string | null): Promise<void>;
  /** Imports the calendar's events now. Rejects with a message fit to show. */
  syncCommunityCalendar(communityId: string): Promise<void>;
  /** Admins only. Google's sign-in page for this club; Google sends the browser back to `returnTo`. */
  startGoogleCalendar(communityId: string, returnTo: string): Promise<string>;
  /** Admins only. The signed-in Google account's calendars, primary first. */
  googleCalendars(communityId: string): Promise<GoogleCalendarChoice[]>;
  /** Admins only. Makes one of those the club calendar (run syncCommunityCalendar after). */
  chooseGoogleCalendar(communityId: string, calendarId: string): Promise<void>;
  /** Admins only. Revokes Google access and removes the Google calendar and what it imported. */
  disconnectGoogleCalendar(communityId: string): Promise<void>;
  leaveCommunity(communityId: string): Promise<void>;
  /** Admins only. */
  updateCommunity(communityId: string, name: string, description: string): Promise<void>;
  /** Admins only. Uploads a new profile picture for the community, or removes it with null. */
  setCommunityPhoto(communityId: string, photo: PickedPhoto | null): Promise<void>;
  removeCommunityMember(communityId: string, userId: string): Promise<void>;
  setCommunityRole(communityId: string, userId: string, role: CommunityRole): Promise<void>;
  /** Makes a new code; the old one stops working. Returns the new code. */
  resetCommunityCode(communityId: string): Promise<string>;
  /** Most members first, with your status in each. */
  popularCommunities(): Promise<PopularCommunity[]>;
  /** Ask to join. Returns 'member' if you're already in. */
  requestToJoin(communityId: string): Promise<'requested' | 'member'>;
  cancelJoinRequest(communityId: string): Promise<void>;
  /** Admins only. */
  respondJoinRequest(communityId: string, userId: string, approve: boolean): Promise<void>;
  setCommunityListed(communityId: string, listed: boolean): Promise<void>;
  /** Live drive time in minutes, with current traffic, from a spot to each mountain (keyed by resort id). */
  getDriveTimes(lat: number, lon: number): Promise<Record<string, number>>;

  /** The signed-in person's school, or null (unknown .edu, or a test account). */
  mySchool(): Promise<School | null>;
  /** Your school's pickup spots first, then general ones. */
  myPickupSpots(): Promise<PickupSpot[]>;
  /** Address suggestions, biased to Colorado. One `sessionToken` per search session (until a retrieve). */
  placeSuggest(query: string, sessionToken: string): Promise<PlaceSuggestion[]>;
  /** The place behind a suggestion. Ends the search session. */
  placeRetrieve(id: string, sessionToken: string): Promise<PlacePoint>;
  /**
   * Driving miles from a pickup spot or searched place to a mountain, measured on the server.
   * Rejects with a PlaceGoneError (see isPlaceGone) when the searched place has run out (search again).
   */
  routeQuote(req: RouteQuoteRequest): Promise<RouteQuote>;

  /** Your Rides: trips I'm driving or riding, upcoming and in progress. */
  myTrips(): Promise<Trip[]>;
  listMessages(rideId: string): Promise<ChatMessage[]>;
  sendMessage(rideId: string, body: string): Promise<void>;
  /** Live chat updates. Returns a function that stops listening. */
  subscribeMessages(rideId: string, onMessage: (m: ChatMessage) => void): () => void;
  /** Passenger: confirm you're in for this leg. */
  confirmMySeat(rideId: string, leg: Leg): Promise<void>;
  /** Driver: mark a passenger picked up or a no-show. */
  confirmPassenger(rideId: string, leg: Leg, riderId: string, status: 'picked_up' | 'no_show'): Promise<void>;
  registerPushToken(token: string, platform: 'ios' | 'android' | 'web'): Promise<void>;

  /** Report a person, or one of their chat messages, reviews or rides. Moderators review reports within 24 hours. */
  report(r: { userId: string; kind: ReportKind; targetId?: string | null; reason: ReportReason; details?: string }): Promise<void>;
  /** Hides each person from the other: rides, chat, reviews, search, friends. Ends any friendship. */
  blockUser(userId: string): Promise<void>;
  unblockUser(userId: string): Promise<void>;
  myBlocks(): Promise<BlockedPerson[]>;
  /** Permanently deletes the account, photos and everything linked to it, then signs out. */
  deleteAccount(): Promise<void>;
}
