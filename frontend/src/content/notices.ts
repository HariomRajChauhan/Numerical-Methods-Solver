/** Shape of the generated public/third-party-notices.json. */

export interface NoticePackage {
  name: string;
  version: string;
  license: string;
  copyright?: string;
  url?: string;
  licenseFile?: string;
  licenseText?: string;
}

export interface NoticeAsset {
  path: string;
  name: string;
  version: string;
  copyright: string;
  license: string;
  sha256: string;
  sourceUrl: string;
  licenseTextPath: string;
}

export interface NoticeDataSource {
  name: string;
  citation: string;
  note: string;
}

export interface NoticesPayload {
  project: {
    name: string;
    version: string;
    buildDate: string;
    licenseMode: string;
    statement: string;
    owner: string;
  };
  generatedFrom: {
    bundleInventory: string;
    manifest: string;
    backendLockfile: string;
    licenseTexts: string[];
  };
  browserPackages: NoticePackage[];
  browserAssetPackages: NoticePackage[];
  shippedFonts: NoticeAsset[];
  dataSources: NoticeDataSource[];
  iconNotices: NoticePackage[];
  backend: {
    source: string;
    lockfileSha256: string;
    runtimePackageCount: number;
    packages: { name: string; version: string; license: string; url?: string }[];
  };
  notes: string[];
}
