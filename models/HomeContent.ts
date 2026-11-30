import { BANNER_LINK_TYPES, HOME_VIDEO_KINDS, type HomeVideoKind } from '@/lib/home-content';
import { Schema, model, models, type Model } from 'mongoose';

export interface HomeBannerMessageDocument {
  icon: string;
  textBefore: string;
  linkType: (typeof BANNER_LINK_TYPES)[number];
  linkLabel: string;
  linkHref: string;
  textAfter: string;
  isActive: boolean;
  order: number;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface HomeAnnouncementDocument {
  title: string;
  message: string;
  imageUrl: string;
  imageAlt: string;
  href: string;
  ctaLabel: string;
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  frequencyHours: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const HomeBannerMessageSchema = new Schema<HomeBannerMessageDocument>(
  {
    icon: { type: String, default: '' },
    textBefore: { type: String, default: '' },
    linkType: { type: String, enum: BANNER_LINK_TYPES, default: 'none' },
    linkLabel: { type: String, default: '' },
    linkHref: { type: String, default: '' },
    textAfter: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const HomeAnnouncementSchema = new Schema<HomeAnnouncementDocument>(
  {
    title: { type: String, required: true },
    message: { type: String, default: '' },
    imageUrl: { type: String, required: true },
    imageAlt: { type: String, required: true },
    href: { type: String, default: '' },
    ctaLabel: { type: String, default: '' },
    isActive: { type: Boolean, default: false },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    frequencyHours: { type: Number, default: 1 },
  },
  { timestamps: true },
);

export const HomeBannerMessageModel: Model<HomeBannerMessageDocument> =
  (models['HomeBannerMessage'] as Model<HomeBannerMessageDocument> | undefined) ||
  model<HomeBannerMessageDocument>('HomeBannerMessage', HomeBannerMessageSchema);

export const HomeAnnouncementModel: Model<HomeAnnouncementDocument> =
  (models['HomeAnnouncement'] as Model<HomeAnnouncementDocument> | undefined) ||
  model<HomeAnnouncementDocument>('HomeAnnouncement', HomeAnnouncementSchema);

export interface HomeVideoDocument {
  kind: HomeVideoKind;
  title: string;
  detail: string;
  duration: string;
  thumbnail: string;
  videoUrl: string;
  isActive: boolean;
  order: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const HomeVideoSchema = new Schema<HomeVideoDocument>(
  {
    kind: { type: String, enum: HOME_VIDEO_KINDS, required: true },
    title: { type: String, required: true },
    detail: { type: String, default: '' },
    duration: { type: String, default: '' },
    thumbnail: { type: String, default: '' },
    videoUrl: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const HomeVideoModel: Model<HomeVideoDocument> =
  (models['HomeVideo'] as Model<HomeVideoDocument> | undefined) ||
  model<HomeVideoDocument>('HomeVideo', HomeVideoSchema);
