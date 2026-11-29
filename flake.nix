{
  description = "mimifuwacc/mimifuwa.cc";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    nix-vite-plus.url = "github:ryoppippi/nix-vite-plus";
  };

  outputs = {
    self,
    nixpkgs,
    flake-utils,
    nix-vite-plus,
  }:
    flake-utils.lib.eachDefaultSystem (system: let
      pkgs = import nixpkgs {
        inherit system;
        config.allowUnfreePredicate = pkg:
          nixpkgs.lib.getName pkg == "1password-cli";
      };
    in {
      devShells = {
        default = pkgs.mkShell {
          packages = with pkgs; [
            _1password-cli
            opentofu
            github-cli
            nix-vite-plus.packages.${system}.vp
          ];
        };

      };
    });
}
