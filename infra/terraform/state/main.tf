terraform {
  required_version = ">= 1.9.0"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

provider "cloudflare" {}

variable "cloudflare_account_id" {
  description = "Cloudflare account that owns the Terraform state bucket."
  type        = string
}

resource "cloudflare_r2_bucket" "terraform_state" {
  account_id = var.cloudflare_account_id
  name       = "mimifuwa-cc-terraform-state"
  location   = "apac"

  lifecycle {
    prevent_destroy = true
  }
}
