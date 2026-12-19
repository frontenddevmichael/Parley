import type { ComponentProps } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  BadgeCheckIcon,
  BellIcon,
  BookOpen01Icon,
  BotIcon,
  BrowserIcon,
  ChartUpIcon,
  CheckIcon,
  ChevronsDownUpIcon,
  CircleIcon,
  Clock01Icon,
  CopyIcon,
  CurrencyIcon,
  ExternalLinkIcon,
  FileUpIcon,
  FlaskConicalIcon,
  Folder01Icon,
  GaugeIcon,
  GlobeIcon,
  HistoryIcon,
  Home01Icon,
  HourglassIcon,
  InboxIcon,
  InfoIcon,
  InstagramIcon,
  LayoutGridIcon,
  ListChecksIcon,
  Logout01Icon,
  Mic01Icon,
  MessageCircleIcon,
  MessageCircleQuestionMarkIcon,
  MessageSquareIcon,
  MonitorIcon,
  MoonIcon,
  MoreHorizontalIcon,
  PlusIcon,
  PlugIcon,
  RefreshCwIcon,
  RocketIcon,
  RotateCcwIcon,
  Search01Icon,
  SendIcon,
  SmartphoneIcon,
  SmileIcon,
  SparklesIcon,
  Sun01Icon,
  TrashIcon,
  TrendingUpIcon,
  Upload01Icon,
  UsersIcon,
  XIcon,
  ZapIcon,
} from "@hugeicons/core-free-icons";

export type AppIconProps = Omit<ComponentProps<typeof HugeiconsIcon>, "icon"> & {
  weight?: string;
  strokeWidth?: number | string;
};

function wrap(icon: (typeof ArrowLeft01Icon), displayName: string) {
  const Wrapped = (props: AppIconProps) => {
    const { weight, strokeWidth = 1.5, ...rest } = props;
    void weight;
    return <HugeiconsIcon icon={icon} strokeWidth={Number(strokeWidth) || 1.5} {...rest} />;
  };
  Wrapped.displayName = displayName;
  return Wrapped;
}

export const ArrowLeft = wrap(ArrowLeft01Icon, "ArrowLeft");
export const ArrowRight = wrap(ArrowRight01Icon, "ArrowRight");
export const Bell = wrap(BellIcon, "Bell");
export const Bot = wrap(BotIcon, "Bot");
export const Check = wrap(CheckIcon, "Check");
export const ChevronsUpDown = wrap(ChevronsDownUpIcon, "ChevronsUpDown");
export const Circle = wrap(CircleIcon, "Circle");
export const Copy = wrap(CopyIcon, "Copy");
export const ExternalLink = wrap(ExternalLinkIcon, "ExternalLink");
export const FileUp = wrap(FileUpIcon, "FileUp");
export const Folder = wrap(Folder01Icon, "Folder");
export const Globe = wrap(GlobeIcon, "Globe");
export const History = wrap(HistoryIcon, "History");
export const Home = wrap(Home01Icon, "Home");
export const Inbox = wrap(InboxIcon, "Inbox");
export const Info = wrap(InfoIcon, "Info");
export const Instagram = wrap(InstagramIcon, "Instagram");
export const LayoutGrid = wrap(LayoutGridIcon, "LayoutGrid");
export const LogOut = wrap(Logout01Icon, "LogOut");
export const MessageCircle = wrap(MessageCircleIcon, "MessageCircle");
export const MessageCircleQuestion = wrap(MessageCircleQuestionMarkIcon, "MessageCircleQuestion");
export const MessageSquare = wrap(MessageSquareIcon, "MessageSquare");
export const Monitor = wrap(MonitorIcon, "Monitor");
export const Moon = wrap(MoonIcon, "Moon");
export const MoreHorizontal = wrap(MoreHorizontalIcon, "MoreHorizontal");
export const Plus = wrap(PlusIcon, "Plus");
export const RefreshCw = wrap(RefreshCwIcon, "RefreshCw");
export const RotateCcw = wrap(RotateCcwIcon, "RotateCcw");
export const Search = wrap(Search01Icon, "Search");
export const Send = wrap(SendIcon, "Send");
export const Smartphone = wrap(SmartphoneIcon, "Smartphone");
export const Sparkles = wrap(SparklesIcon, "Sparkles");
export const Sun = wrap(Sun01Icon, "Sun");
export const Trash2 = wrap(TrashIcon, "Trash2");
export const TrendingUp = wrap(TrendingUpIcon, "TrendingUp");
export const Upload = wrap(Upload01Icon, "Upload");
export const Users = wrap(UsersIcon, "Users");
export const X = wrap(XIcon, "X");

export const ArrowUpRight = wrap(ArrowUpRight01Icon, "ArrowUpRight");
export const BookOpen = wrap(BookOpen01Icon, "BookOpen");
export const Browser = wrap(BrowserIcon, "Browser");
export const ChartLineUp = wrap(ChartUpIcon, "ChartLineUp");
export const ChatsCircle = wrap(MessageCircleIcon, "ChatsCircle");
export const Clock = wrap(Clock01Icon, "Clock");
export const CurrencyNgn = wrap(CurrencyIcon, "CurrencyNgn");
export const Flask = wrap(FlaskConicalIcon, "Flask");
export const Gauge = wrap(GaugeIcon, "Gauge");
export const Hourglass = wrap(HourglassIcon, "Hourglass");
export const Lightning = wrap(ZapIcon, "Lightning");
export const ListChecks = wrap(ListChecksIcon, "ListChecks");
export const Microphone = wrap(Mic01Icon, "Microphone");
export const Plugs = wrap(PlugIcon, "Plugs");
export const Rocket = wrap(RocketIcon, "Rocket");
export const SealCheck = wrap(BadgeCheckIcon, "SealCheck");
export const Smiley = wrap(SmileIcon, "Smiley");
export const Warning = wrap(Alert01Icon, "Warning");
