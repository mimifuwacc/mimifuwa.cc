terraform {
  required_version = ">= 1.9.0"

  backend "s3" {
    bucket                      = "mimifuwa-cc-terraform-state"
    key                         = "mimifuwa.cc/preview.tfstate"
    region                      = "auto"
    use_lockfile                = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
    use_path_style              = true
  }

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
    github = {
      source  = "integrations/github"
      version = "~> 6.0"
    }
  }
}

provider "cloudflare" {}

provider "github" {
  owner = var.github_owner
}
