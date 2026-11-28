#!/usr/bin/env bash
#MISE description="Series integrity — patches, series and the tree"
#MISE dir="{{config_root}}"
set -euo pipefail

bats ./test/scripts
