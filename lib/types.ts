/** Details read from the file itself. Any of them can be missing. */
export type PhotoDetails = {
  camera?: string;
  lens?: string;
  aperture?: number;
  shutter?: string;
  iso?: number;
  focalLength?: number;
  latitude?: number;
  longitude?: number;
};

export type Photo = {
  id: string;
  name: string;
  type: string;
  size: number;
  kind: "image" | "video";
  width: number;
  height: number;
  /** Seconds, for videos. */
  duration?: number;
  /** Wall-clock time where the photo was taken, with no time zone. */
  takenAt: string;
  uploadedAt: string;
  /** Average colour, shown while the thumbnail loads. */
  color: string;
  hasThumb: boolean;
  hasPreview: boolean;
  details: PhotoDetails;
  /** Written by the owner. */
  caption?: string;
  favorite: boolean;
  albumIds: string[];
  trashedAt: string | null;
  /** From 0 to 1. 0.5 is revealing and 1 is nude. Missing until checked. */
  nudity?: number;
  /** Looked suspicious, and waits blurred for a careful check. */
  nudityDoubt?: boolean;
  /** Set when the owner chose to blur it, or not to, themselves. */
  blur?: boolean;
  /** In Hidden, behind its PIN. The library never holds these. */
  hidden?: boolean;
  /** The folder it lives in. Photos in a folder stay out of Photos. */
  folderId?: string;
};

export type Album = { id: string; name: string; createdAt: string };
/** Named like an album, but its photos live inside it. */
export type Folder = Album & {
  /** Its photos also show in Photos. Off keeps them only in the folder. */
  showInPhotos: boolean;
};
export type FolderChange = Partial<Pick<Folder, "name" | "showInPhotos">>;

export type NudityResult = {
  id: string;
  nudity: number;
  nudityDoubt: boolean;
};

export type Sensitivity = "low" | "medium" | "high";
/** Choices that apply on every device. */
export type Settings = {
  blurNudity: boolean;
  sensitivity: Sensitivity;
  /** Zero keeps items in the trash until someone deletes them. */
  trashDays: number;
  /** How long a device stays unlocked after the password. */
  unlockDays: number;
  slideSeconds: number;
  autoplayVideos: boolean;
  loopVideos: boolean;
  showMemories: boolean;
  clock24: boolean;
};
export const DEFAULT_SETTINGS: Settings = {
  blurNudity: true,
  sensitivity: "medium",
  trashDays: 30,
  unlockDays: 30,
  slideSeconds: 5,
  autoplayVideos: true,
  loopVideos: false,
  showMemories: true,
  clock24: false,
};

/** What the server tells about itself. */
export type ServerInfo = {
  version: string;
  system: string;
  processors: number;
  memory: number | null;
  uptimeSeconds: number;
  dataFolder: string;
  dataSize: number;
  unfinishedUploads: number;
};

/** A device that was unlocked with the password. Times are in seconds. */
export type DeviceSession = {
  id: string;
  /** "app" is Appy's own Android app, not a browser. */
  kind: "app" | "phone" | "tablet" | "computer";
  /** The phone's model for the app, the browser otherwise. */
  name: string;
  system: string;
  appVersion?: string;
  address?: string;
  createdAt: number;
  lastSeen: number;
  expiresAt: number;
  current: boolean;
};

/** Bytes on the server's disk. */
export type Space = { free: number; total: number };

export type Library = {
  photos: Photo[];
  albums: Album[];
  folders: Folder[];
  settings: Settings;
  space: Space | null;
};

export type PhotoChange = {
  favorite?: boolean;
  /** An empty caption removes it. */
  caption?: string;
  trashed?: boolean;
  blur?: boolean;
  addAlbum?: string;
  removeAlbum?: string;
  /** Moves into Hidden, or back out of it. */
  hidden?: boolean;
  /** Moves into a folder, or back to Photos with null. */
  folderId?: string | null;
};

export type FileVariant = "original" | "preview" | "thumb";

export const MAX_CAPTION = 500;
export const MAX_FILE_BYTES = 2 * 1024 ** 3;

/** One face in one photo. */
export type Face = {
  id: string;
  /** Left, top, width and height, as parts of the photo from 0 to 1. */
  box: [number, number, number, number];
  /** What the face looks like, as 128 small numbers in base64. */
  code: string;
  personId: string | null;
  /** The owner chose this person, so scans leave it alone. */
  checked?: boolean;
};

export type Person = {
  id: string;
  /** Empty until the owner names them. */
  name: string;
  hidden: boolean;
  /** Set when this turned out to be the same person as another one. */
  mergedInto?: string | null;
  /** The owner split this person off, so scans never merge it. */
  separate?: boolean;
};

export type PersonChange = { id: string } & Partial<Omit<Person, "id">>;
export type FaceRef = { photoId: string; faceId: string };
export type FaceScan = {
  photos: { id: string; faces: Face[] }[];
  people: Person[];
};
export type FaceLibrary = {
  enabled: boolean;
  people: Person[];
  /** Faces by photo id. A scanned photo without faces has an empty list. */
  photos: Record<string, Face[]>;
};
