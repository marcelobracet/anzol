import {
  AlignLeft,
  BadgeCheck,
  Clapperboard,
  Columns2,
  FormInput,
  Heading,
  IdCard,
  Image,
  ListChecks,
  ListOrdered,
  Loader,
  MessageSquareQuote,
  MessagesSquare,
  Mic,
  Minus,
  MousePointerClick,
  MoveVertical,
  Percent,
  SquareUserRound,
  Timer,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { BlockType } from "@/features/steps/blocks/schema";

// Desenho de cada tipo de bloco, na biblioteca e na lista da etapa.
export const BLOCK_ICONS_BY_TYPE: Record<BlockType, LucideIcon> = {
  title: Heading,
  text: AlignLeft,
  card: IdCard,
  answerCard: SquareUserRound,
  quote: MessageSquareQuote,
  timeline: ListOrdered,
  media: Image,
  voiceNote: Mic,
  button: MousePointerClick,
  badge: BadgeCheck,
  options: ListChecks,
  percentages: Percent,
  leadForm: FormInput,
  loading: Loader,
  timer: Timer,
  video: Clapperboard,
  result: Trophy,
  testimonials: MessagesSquare,
  spacer: MoveVertical,
  divider: Minus,
  columns: Columns2,
};

export function BlockTypeIcon({ type, className }: { type: BlockType; className?: string }) {
  const Icon = BLOCK_ICONS_BY_TYPE[type];
  return <Icon className={className} aria-hidden />;
}
