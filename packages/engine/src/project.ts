/**
 * ADR-057: a collection that is being prepared: its Bazis project has come, its models are not on
 * the site yet. The staff gather here what it needs; the page counts what is still missing. An
 * office matter: never sent to the site. Like every catalogue entry it is closed, not deleted.
 */
export interface CollectionProject {
  /** "x_c…", assigned by the server */
  id: string;
  /** the collection's name, as it will stand on the site */
  name: string;
  note?: string;
  photos: string[];
  /** Bazis and other model files; what is behind the address is encrypted (server/files.ts) */
  files: ProjectFile[];
  /** the boards it is offered in */
  decors: string[];
  /** the fittings it is made with */
  hardware: string[];
  /** true = no longer prepared (it is on the site, or given up) */
  closed: boolean;
}
export interface ProjectFile {
  name: string;
  url: string;
  sizeKb: number;
}
