export interface User {
  id: string;
  username: string;
  avatar_url: string | null;
}
export interface Config {
  demo_mode: boolean;
  local_login: boolean;
  version: string;
}
export interface Repository {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  is_linked: boolean;
}
export interface Finding {
  scanner?: string;
  severity?: string;
  vulnerability_id?: string;
  file?: string;
  line?: number;
  description?: string;
  explanation?: string;
  recommendation?: string;
  recommendations?: string[];
  code_fix?: unknown;
  test_status?: string;
}
export interface AgentTask {
  id: string;
  agent: string;
  status: string;
  reason: string | null;
  report: {
    findings?: Finding[];
    details?: string;
    reason?: string;
    demo?: boolean;
    status?: string;
    [key: string]: unknown;
  } | null;
}
export interface Review {
  id: string;
  repository: string;
  pull_request_number: number;
  status: string;
  score: number | null;
  security_score: number | null;
  architecture_score: number | null;
  performance_score: number | null;
  documentation_score: number | null;
  created_at: string | null;
  updated_at: string | null;
  tasks?: AgentTask[];
}
export interface Policy {
  slack_webhook_url: string | null;
  min_security_score: number;
  min_overall_score: number;
  enabled_agents: string[];
}
export const agents = [
  {
    key: "security-agent",
    name: "Security",
    description:
      "Find vulnerable code, exposed secrets, and unsafe dependencies.",
  },
  {
    key: "code-review-agent",
    name: "Code quality",
    description: "Review architecture, readability, and performance.",
  },
  {
    key: "testing-agent",
    name: "Tests",
    description: "Identify missing tests and suggest useful test cases.",
  },
  {
    key: "documentation-agent",
    name: "Documentation",
    description: "Review project documentation and suggest improvements.",
  },
  {
    key: "deployment-agent",
    name: "Release gate",
    description: "Check completed analysis against your minimum scores.",
  },
];
