-- =============================================================================
-- Migration 001: Enum Types
-- Sprint: S1.04 — Database Schema v1
-- Description: Create all custom enum types used across the schema
-- =============================================================================

-- User roles
CREATE TYPE role_enum AS ENUM ('user', 'admin');

-- Account status
CREATE TYPE status_enum AS ENUM ('active', 'disabled');

-- Subscription status
CREATE TYPE sub_status_enum AS ENUM ('active', 'paused', 'cancelled', 'expired');

-- Credit transaction types
CREATE TYPE txn_type_enum AS ENUM ('deduction', 'refund', 'monthly_reset', 'manual_adjustment');

-- Voice profile status
CREATE TYPE voice_status_enum AS ENUM ('processing', 'ready', 'failed');

-- Generation types (TTS modes)
CREATE TYPE gen_type_enum AS ENUM ('tts', 'clone', 'style', 'video');

-- Generation status
CREATE TYPE gen_status_enum AS ENUM ('pending', 'processing', 'completed', 'failed');

-- Video job status (mirrors gen_status but for video pipeline)
CREATE TYPE job_status_enum AS ENUM ('pending', 'processing', 'completed', 'failed');

-- Provider health status
CREATE TYPE health_status_enum AS ENUM ('healthy', 'degraded', 'unhealthy', 'offline');

-- Circuit breaker state
CREATE TYPE circuit_enum AS ENUM ('closed', 'open', 'half_open');
