export type TicketItem = {
  id: number;
  subject: string;
  customer: string;
  initials: string;
  avatarColor: string;
  priority: "Low" | "Medium" | "High" | "Urgent";
  status: "Open" | "Pending" | "Solved" | "New";
  assignee: string;
  assigneeInitials: string;
  assigneeColor: string;
  updated: string;
};

export const tickets: TicketItem[] = [
  { id: 1024, subject: "Order not delivered yet", customer: "Rahul Verma", initials: "RV", avatarColor: "avatar-blue", priority: "High", status: "Open", assignee: "Amit Mehta", assigneeInitials: "AM", assigneeColor: "avatar-pink", updated: "2 min ago" },
  { id: 1023, subject: "Request for product refund", customer: "Sneha Patel", initials: "SP", avatarColor: "avatar-pink", priority: "Urgent", status: "Pending", assignee: "Priya Shah", assigneeInitials: "PS", assigneeColor: "avatar-purple", updated: "18 min ago" },
  { id: 1022, subject: "Laptop warranty registration", customer: "Arjun Nair", initials: "AN", avatarColor: "avatar-green", priority: "Medium", status: "Open", assignee: "Neha Kapoor", assigneeInitials: "NK", assigneeColor: "avatar-green", updated: "42 min ago" },
  { id: 1021, subject: "Payment deducted twice", customer: "Ishita Rao", initials: "IR", avatarColor: "avatar-orange", priority: "Urgent", status: "New", assignee: "Unassigned", assigneeInitials: "—", assigneeColor: "avatar-muted", updated: "1 hr ago" },
  { id: 1020, subject: "Need invoice for my order", customer: "Kabir Shah", initials: "KS", avatarColor: "avatar-purple", priority: "Low", status: "Solved", assignee: "Amit Mehta", assigneeInitials: "AM", assigneeColor: "avatar-pink", updated: "3 hrs ago" },
  { id: 1019, subject: "Product arrived with damaged box", customer: "Meera Joshi", initials: "MJ", avatarColor: "avatar-green", priority: "Medium", status: "Open", assignee: "Neha Kapoor", assigneeInitials: "NK", assigneeColor: "avatar-green", updated: "4 hrs ago" },
  { id: 1018, subject: "Change delivery address", customer: "Dev Malhotra", initials: "DM", avatarColor: "avatar-orange", priority: "Low", status: "Pending", assignee: "Priya Shah", assigneeInitials: "PS", assigneeColor: "avatar-purple", updated: "Yesterday" }
];
