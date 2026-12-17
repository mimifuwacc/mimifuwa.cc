variable "repository" {
  description = "GitHub repository name (without the owner)."
  type        = string
}

variable "environment" {
  description = "GitHub Actions environment name."
  type        = string
}

variable "variables" {
  description = "Actions variables to manage in the environment."
  type        = map(string)
  default     = {}
}

variable "spotify_playlist_id" {
  description = "Spotify playlist ID used by the On Repeat Worker endpoint."
  type        = string
  default     = "07cQ6HJacPocpTInt52Taj"
}
