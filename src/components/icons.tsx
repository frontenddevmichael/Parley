import type { ComponentProps, ElementType } from "react";
import { forwardRef } from "react";
import {
  AlertTriangle as AlertTriangleIcon,
  AppWindow as AppWindowIcon,
  ArrowLeft as ArrowLeftIcon,
  ArrowRight as ArrowRightIcon,
  ArrowUpRight as ArrowUpRightIcon,
  BadgeCheck as BadgeCheckIcon,
  Bell as BellIcon,
  BookOpen as BookOpenIcon,
  Bot as BotIcon,
  Camera as CameraIcon,
  ChartLine as ChartLineIcon,
  Check as CheckIcon,
  ChevronRight as ChevronRightIcon,
  ChevronsUpDown as ChevronsUpDownIcon,
  ChevronsLeft as ChevronsLeftIcon,
  ChevronsRight as ChevronsRightIcon,
  Circle as CircleIcon,
  Close as CloseIcon,
  Coins as CoinsIcon,
  Copy as CopyIcon,
  DollarSign as DollarSignIcon,
  ExternalLink as ExternalLinkIcon,
  FileUp as FileUpIcon,
  FlaskConical as FlaskConicalIcon,
  Folder as FolderIcon,
  Globe as GlobeIcon,
  History as HistoryIcon,
  Home as HomeIcon,
  Hourglass as HourglassIcon,
  Inbox as InboxIcon,
  InfoCircle as InfoCircleIcon,
  LayoutGrid as LayoutGridIcon,
  ListChecks as ListChecksIcon,
  LogOut as LogOutIcon,
  MessageCircle as MessageCircleIcon,
  MessageCircleQuestion as MessageCircleQuestionIcon,
  MessageSquare as MessageSquareIcon,
  Microphone as MicrophoneIcon,
  Monitor as MonitorIcon,
  Mail as MailIcon,
  Phone as PhoneIcon,
  Package as PackageIcon,
  Moon as MoonIcon,
  MoreHorizontal as MoreHorizontalIcon,
  Plus as PlusIcon,
  Plug as PlugIcon,
  Refresh as RefreshIcon,
  Rocket as RocketIcon,
  RotateCcw as RotateCcwIcon,
  Search as SearchIcon,
  Send as SendIcon,
  Smile as SmileIcon,
  Smartphone as SmartphoneIcon,
  Sparkles as SparklesIcon,
  Sun as SunIcon,
  Trash2 as Trash2Icon,
  TrendingUp as TrendingUpIcon,
  Upload as UploadIcon,
  Users as UsersIcon,
  UserCircle as UserCircleIcon,
  Wallet as WalletIcon,
  Zap as ZapIcon,
  Clock as ClockIcon,
  Gauge as GaugeIcon,
} from "@withicons/react/solid";

export type AppIconProps = Omit<ComponentProps<"svg">, "ref"> & {
  size?: number | string;
  color?: string;
  weight?: string;
  strokeWidth?: number | string;
};

function wrap(Icon: ElementType, displayName: string) {
  const Wrapped = forwardRef<SVGSVGElement, AppIconProps>((props, ref) => {
    const { weight, strokeWidth, ...rest } = props;
    void weight;
    void strokeWidth;
    return <Icon ref={ref} {...rest} />;
  });
  Wrapped.displayName = displayName;
  return Wrapped;
}

export const ArrowLeft = wrap(ArrowLeftIcon, "ArrowLeft");
export const ArrowRight = wrap(ArrowRightIcon, "ArrowRight");
export const Bell = wrap(BellIcon, "Bell");
export const Bot = wrap(BotIcon, "Bot");
export const Check = wrap(CheckIcon, "Check");
export const ChevronsUpDown = wrap(ChevronsUpDownIcon, "ChevronsUpDown");
export const ChevronRight = wrap(ChevronRightIcon, "ChevronRight");
export const ChevronsLeft = wrap(ChevronsLeftIcon, "ChevronsLeft");
export const ChevronsRight = wrap(ChevronsRightIcon, "ChevronsRight");
export const Circle = wrap(CircleIcon, "Circle");
export const Coins = wrap(CoinsIcon, "Coins");
export const Copy = wrap(CopyIcon, "Copy");
export const ExternalLink = wrap(ExternalLinkIcon, "ExternalLink");
export const FileUp = wrap(FileUpIcon, "FileUp");
export const Folder = wrap(FolderIcon, "Folder");
export const Globe = wrap(GlobeIcon, "Globe");
export const History = wrap(HistoryIcon, "History");
export const Home = wrap(HomeIcon, "Home");
export const Inbox = wrap(InboxIcon, "Inbox");
export const Info = wrap(InfoCircleIcon, "Info");
export const Instagram = wrap(CameraIcon, "Instagram");
export const LayoutGrid = wrap(LayoutGridIcon, "LayoutGrid");
export const LogOut = wrap(LogOutIcon, "LogOut");
export const Mail = wrap(MailIcon, "Mail");
export const MessageCircle = wrap(MessageCircleIcon, "MessageCircle");
export const MessageCircleQuestion = wrap(MessageCircleQuestionIcon, "MessageCircleQuestion");
export const MessageSquare = wrap(MessageSquareIcon, "MessageSquare");
export const Monitor = wrap(MonitorIcon, "Monitor");
export const Moon = wrap(MoonIcon, "Moon");
export const MoreHorizontal = wrap(MoreHorizontalIcon, "MoreHorizontal");
export const Plus = wrap(PlusIcon, "Plus");
export const RefreshCw = wrap(RefreshIcon, "RefreshCw");
export const RotateCcw = wrap(RotateCcwIcon, "RotateCcw");
export const Search = wrap(SearchIcon, "Search");
export const Send = wrap(SendIcon, "Send");
export const Smartphone = wrap(SmartphoneIcon, "Smartphone");
export const Sparkles = wrap(SparklesIcon, "Sparkles");
export const Sun = wrap(SunIcon, "Sun");
export const Trash2 = wrap(Trash2Icon, "Trash2");
export const TrendingUp = wrap(TrendingUpIcon, "TrendingUp");
export const Upload = wrap(UploadIcon, "Upload");
export const Users = wrap(UsersIcon, "Users");
export const UserCircle = wrap(UserCircleIcon, "UserCircle");
export const X = wrap(CloseIcon, "X");

export const ArrowUpRight = wrap(ArrowUpRightIcon, "ArrowUpRight");
export const BookOpen = wrap(BookOpenIcon, "BookOpen");
export const Browser = wrap(AppWindowIcon, "Browser");
export const ChartLineUp = wrap(ChartLineIcon, "ChartLineUp");
export const ChatsCircle = wrap(MessageCircleIcon, "ChatsCircle");
export const Clock = wrap(ClockIcon, "Clock");
export const CurrencyNgn = wrap(DollarSignIcon, "CurrencyNgn");
export const Flask = wrap(FlaskConicalIcon, "Flask");
export const Gauge = wrap(GaugeIcon, "Gauge");
export const Hourglass = wrap(HourglassIcon, "Hourglass");
export const Lightning = wrap(ZapIcon, "Lightning");
export const ListChecks = wrap(ListChecksIcon, "ListChecks");
export const Microphone = wrap(MicrophoneIcon, "Microphone");
export const Package = wrap(PackageIcon, "Package");
export const Phone = wrap(PhoneIcon, "Phone");
export const Plugs = wrap(PlugIcon, "Plugs");
export const Rocket = wrap(RocketIcon, "Rocket");
export const SealCheck = wrap(BadgeCheckIcon, "SealCheck");
export const Smiley = wrap(SmileIcon, "Smiley");
export const Warning = wrap(AlertTriangleIcon, "Warning");

export const Wallet = wrap(WalletIcon, "Wallet");
