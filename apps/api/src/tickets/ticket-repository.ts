import type {
  CreateTicketInput,
  PublicSolution,
  ReplyKind,
  TicketPriority,
  TicketReplyStatus,
  TicketSearch,
  TicketSort,
  TicketStatus,
  TicketStatusFilter
} from "./ticket-contract.js";
import type { TicketVisibility } from "./ticket-contract.js";
import type { PublicProfile } from "../profiles/profile-contract.js";

export type { CreateTicketInput } from "./ticket-contract.js";
export type { TicketPriority, TicketSearch, TicketSort } from "./ticket-contract.js";

export interface TicketRecord {
  id: string;
  title: string;
  description: string;
  setup: string;
  additionalInformation: string | null;
  status: TicketStatus;
  replyStatus?: TicketReplyStatus;
  priority: TicketPriority;
  visibility: TicketVisibility;
  creatorUserId: string | null;
  assignedTechnicianId: string | null;
  /** The assigned technician's name; omitted means unassigned. */
  assignedTechnicianName?: string | null;
  createdByName: string | null;
  createdByProfile?: PublicProfile | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewAttachmentRecord {
  id: string;
  objectKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface AttachmentRecord extends NewAttachmentRecord {
  ticketId: string;
  createdAt: Date;
}

export type VoteValue = -1 | 1;

export interface VoteState {
  upvotes: number;
  downvotes: number;
  userVote: VoteValue | null;
}

export type SetReplyVoteResult = { type: "updated"; vote: VoteState } | { type: "reply-not-found" };

export interface EndorsementRecord {
  id: string;
  technicianId: string;
  technicianName: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReplyRecord extends VoteState {
  id: string;
  ticketId: string;
  kind: ReplyKind;
  body: string;
  createdByName: string | null;
  createdByProfile?: PublicProfile | null;
  createdAt: Date;
  endorsements: EndorsementRecord[];
}

export interface EndorseReplyRecordInput {
  notes: string | null;
  markResolved: boolean;
}

export type EndorseResult =
  | { type: "endorsed"; reply: ReplyRecord; ticket: TicketRecord }
  | { type: "reply-not-found" }
  | { type: "not-a-solution" }
  | { type: "invalid-transition" };

export type WithdrawResult = { type: "withdrawn" } | { type: "endorsement-not-found" };

export type AssignmentResult =
  | { type: "updated"; ticket: TicketRecord }
  | { type: "ticket-not-found" }
  | { type: "invalid-technician" };

export type ReplyCreationResult =
  | { type: "created"; reply: ReplyRecord }
  | { type: "ticket-not-found" }
  | { type: "ticket-closed" };

export type UpdateReplyStatusResult =
  { type: "updated"; ticket: TicketRecord } | { type: "ticket-not-found" } | { type: "not-owner" };

export type StatusUpdateResult =
  | { type: "updated"; ticket: TicketRecord }
  | { type: "unchanged"; ticket: TicketRecord }
  | { type: "ticket-not-found" }
  | { type: "invalid-transition" };

export type PriorityUpdateResult =
  | { type: "updated"; ticket: TicketRecord }
  | { type: "unchanged"; ticket: TicketRecord }
  | { type: "ticket-not-found" };

export type CompleteTicketResult =
  | { type: "updated"; ticket: TicketRecord }
  | { type: "unchanged"; ticket: TicketRecord }
  | { type: "ticket-not-found" }
  | { type: "not-owner" }
  | { type: "invalid-transition" };

export type SetTicketVoteResult =
  { type: "updated"; vote: VoteState } | { type: "ticket-not-found" };

export interface TicketRepository {
  searchPublicSolutions(query: string, limit: number): Promise<PublicSolution[]>;
  create(
    input: CreateTicketInput,
    creator?: TicketCreator | null,
    attachments?: NewAttachmentRecord[]
  ): Promise<TicketRecord>;
  listTicketVotes(
    ticketIds: string[],
    userId?: string
  ): Promise<Array<VoteState & { ticketId: string }>>;
  getTicketVote(ticketId: string, userId?: string): Promise<VoteState | null>;
  setTicketVote(
    ticketId: string,
    userId: string,
    value: VoteValue | null
  ): Promise<SetTicketVoteResult>;
  /**
   * Lists the tickets the viewer may see. With `search`, only tickets whose text or reply bodies
   * match are returned; an `any` search is ordered by matched terms instead of `sort`.
   */
  listRecent(
    limit: number,
    viewer?: TicketViewer | null,
    sort?: TicketSort,
    search?: TicketSearch,
    status?: TicketStatusFilter
  ): Promise<TicketRecord[]>;
  listByCreator?(creatorUserId: string, limit: number): Promise<TicketRecord[]>;
  findById(id: string): Promise<TicketRecord | null>;
  /** Present on repositories used by the attachment routes; optional for focused legacy test fakes. */
  listAttachments?(ticketId: string): Promise<AttachmentRecord[]>;
  /** Present on repositories used by the attachment routes; optional for focused legacy test fakes. */
  findAttachment?(ticketId: string, attachmentId: string): Promise<AttachmentRecord | null>;
  createReply(
    ticketId: string,
    body: string,
    kind?: ReplyKind,
    creator?: TicketCreator | null
  ): Promise<ReplyCreationResult>;
  listRecentReplies(ticketId: string, limit: number, userId?: string): Promise<ReplyRecord[]>;
  setReplyVote(
    ticketId: string,
    replyId: string,
    userId: string,
    value: VoteValue | null
  ): Promise<SetReplyVoteResult>;
  updateReplyStatus?(
    ticketId: string,
    ownerUserId: string,
    replyStatus: TicketReplyStatus
  ): Promise<UpdateReplyStatusResult>;
  /** Lets the ticket's creator confirm a RESOLVED ticket as COMPLETED. */
  completeTicket?(ticketId: string, ownerUserId: string): Promise<CompleteTicketResult>;
  /**
   * Changes the assignee and, in the same transaction, notifies the new and previous assignees
   * other than the acting technician (ADR-022).
   */
  assignTechnician(
    ticketId: string,
    assignedTechnicianId: string | null,
    actorUserId: string
  ): Promise<AssignmentResult>;
  /** Applies a technician status change and notifies the ticket's creator in one transaction. */
  updateStatus(
    ticketId: string,
    status: TicketStatus,
    actorUserId: string
  ): Promise<StatusUpdateResult>;
  updatePriority(ticketId: string, priority: TicketPriority): Promise<PriorityUpdateResult>;
  /**
   * Creates or replaces a technician's endorsement of a solution. With `markResolved`, the
   * ticket is moved to RESOLVED through the status rule in the same transaction.
   */
  endorseReply(
    ticketId: string,
    replyId: string,
    technicianId: string,
    input: EndorseReplyRecordInput
  ): Promise<EndorseResult>;
  withdrawEndorsement(
    ticketId: string,
    replyId: string,
    technicianId: string
  ): Promise<WithdrawResult>;
}

export interface TicketCreator {
  id: string;
  name: string;
}

export interface TicketViewer {
  id: string;
  role: "USER" | "TECHNICIAN";
}
