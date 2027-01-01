# EMRALD CAS Product Specification

## Purpose

EMRALD CAS (EMRALD Client Acquisition System) is a modular SaaS platform for managing workspaces, client acquisition campaigns, prospect discovery, qualification, outreach, approvals, communications, CRM, proposals, tasks, meetings, and analytics.

## Initial Milestone

This milestone establishes the application architecture only. It does not implement authentication, database access, dashboard data, AI integrations, communication integrations, automation, or business workflows.

## Core Domains

- Workspaces and team management
- Campaigns and prospect discovery
- Research and qualification
- Outreach and approval workflows
- Communications and CRM
- Deals, tasks, meetings, and proposals
- Clients and relationship history
- AI-assisted operations
- Knowledge management
- Automation and analytics

## Product Principles

- Server-side business logic and database access
- Explicit approval points for externally visible actions
- Auditable AI and automation decisions
- Tenant/workspace isolation
- Progressive delivery in independently owned modules
- Human-readable interfaces with no fabricated operational data

## Future Scope

Authentication, Supabase persistence, AI providers, email, WhatsApp, CRM integrations, background workers, notification systems, and reporting will be introduced behind explicit architecture boundaries in later milestones.
