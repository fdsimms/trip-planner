import { requireNativeModule } from "expo";

/** ios/PhoneSheetsModule.swift. */
export const PhoneSheets = requireNativeModule<{
  /** Opens a file over the app, with a way back and a way to share or save it. A contact opens as a new one, ready to save. `data` is base64. */
  show(name: string, data: string): Promise<void>;
  /** Keeps what the share card sends things in with, and where to. An empty one takes it away. */
  share(key: string, site: string): Promise<void>;
  /** Opens iOS's print panel for the page as it is. `title` is what the job is called. */
  print(title: string): Promise<void>;
}>("PhoneSheets");
