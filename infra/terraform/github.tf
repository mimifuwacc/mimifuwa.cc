variable "github_owner" {
  description = "GitHub account that owns the site repository."
  type        = string
  default     = "mimifuwacc"
}

variable "cloudflare_account_id" {
  description = "Cloudflare account ID used for the preview deployment."
  type        = string
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone ID for mimifuwa.cc."
  type        = string
}

variable "preview_site_url" {
  description = "Canonical URL for the preview Worker."
  type        = string
  default     = "https://preview.mimifuwa.cc"
}

variable "preview_worker_name" {
  description = "Cloudflare Worker name used by the preview deployment."
  type        = string
  default     = "mimifuwa-cc-preview"
}

variable "preview_content_bucket" {
  description = "Shared R2 bucket used by the preview Worker and content previews."
  type        = string
  default     = "mimifuwa-cc-preview-storage"
}

variable "spotify_playlist_id" {
  description = "Spotify playlist ID used by the On Repeat Worker endpoint."
  type        = string
  default     = "07cQ6HJacPocpTInt52Taj"
}

resource "github_repository_environment" "preview" {
  repository  = "mimifuwa.cc"
  environment = "preview"
}

resource "github_branch_protection" "content_main" {
  repository_id = "mimifuwa.cc-content"
  pattern       = "main"

  required_status_checks {
    strict   = false
    contexts = ["build / build", "plan"]
  }
}

resource "github_actions_variable" "site_url" {
  repository    = "mimifuwa.cc"
  variable_name = "SITE_URL"
  value         = var.preview_site_url
}

resource "github_actions_variable" "cloudflare_account_id" {
  repository    = "mimifuwa.cc"
  variable_name = "CLOUDFLARE_ACCOUNT_ID"
  value         = var.cloudflare_account_id
}

resource "github_actions_variable" "cloudflare_zone_id" {
  repository    = "mimifuwa.cc"
  variable_name = "CLOUDFLARE_ZONE_ID"
  value         = var.cloudflare_zone_id
}

resource "github_actions_variable" "cloudflare_worker_name" {
  repository    = "mimifuwa.cc"
  variable_name = "CLOUDFLARE_WORKER_NAME"
  value         = var.preview_worker_name
}

resource "github_actions_variable" "content_bucket" {
  repository    = "mimifuwa.cc"
  variable_name = "CONTENT_BUCKET"
  value         = var.preview_content_bucket
}

resource "github_actions_variable" "spotify_playlist_id" {
  repository    = "mimifuwa.cc-content"
  variable_name = "SPOTIFY_PLAYLIST_ID"
  value         = var.spotify_playlist_id
}

resource "github_actions_environment_variable" "preview_spotify_playlist_id" {
  repository    = "mimifuwa.cc"
  environment   = github_repository_environment.preview.environment
  variable_name = "SPOTIFY_PLAYLIST_ID"
  value         = var.spotify_playlist_id
}


import {
  to = github_actions_variable.site_url
  id = "mimifuwa.cc:SITE_URL"
}

import {
  to = github_actions_variable.cloudflare_account_id
  id = "mimifuwa.cc:CLOUDFLARE_ACCOUNT_ID"
}

import {
  to = github_actions_variable.cloudflare_zone_id
  id = "mimifuwa.cc:CLOUDFLARE_ZONE_ID"
}

import {
  to = github_actions_variable.cloudflare_worker_name
  id = "mimifuwa.cc:CLOUDFLARE_WORKER_NAME"
}

import {
  to = github_actions_variable.spotify_playlist_id
  id = "mimifuwa.cc-content:SPOTIFY_PLAYLIST_ID"
}

resource "cloudflare_workers_custom_domain" "preview" {
  account_id = var.cloudflare_account_id
  hostname   = "preview.mimifuwa.cc"
  service    = var.preview_worker_name
  zone_id    = var.cloudflare_zone_id
}
