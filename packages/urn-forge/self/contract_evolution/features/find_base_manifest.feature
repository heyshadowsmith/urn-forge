Feature: The base manifest of gate 5

  Gate 5 compares a manifest with its manifest of the tree at the base: the file at its path, or, when
  it moved, the manifest with the URN of its domain, in its folder first and then in the whole tree. A
  rename or a move does not hide a change. With no base, gate 5 gives the warning base-missing.

  Scenario Outline: The base is at the path, or has the URN of the domain
    When I run "find_base_manifest" with:
      | manifest_path | domain_urn          | tree_manifests |
      | <path>        | urn:demo:movement   | <tree>         |
    Then the output is "base_found":
      | manifest_path |
      | <base>        |

    Examples:
      | path                                     | tree                                                                                                                                                                                         | base                                     |
      | contracts/movement/movement.manifest.yaml | [{"manifest_path": "contracts/movement/movement.manifest.yaml", "domain_urn": "urn:demo:other"}]                                                                                             | contracts/movement/movement.manifest.yaml |
      | contracts/movement/movement.manifest.yaml | [{"manifest_path": "src/domain.manifest.yaml", "domain_urn": "urn:demo:movement"}]                                                                                                           | src/domain.manifest.yaml                 |
      | contracts/movement/movement.manifest.yaml | [{"manifest_path": "old/movement.manifest.yaml", "domain_urn": "urn:demo:movement"}, {"manifest_path": "contracts/movement/domain.manifest.yaml", "domain_urn": "urn:demo:movement"}]          | contracts/movement/domain.manifest.yaml  |

  Scenario Outline: A manifest with no base is new
    When I run "find_base_manifest" with:
      | manifest_path                            | domain_urn | tree_manifests |
      | contracts/movement/movement.manifest.yaml | <urn>      | <tree>         |
    Then the output is "base_missing"

    Examples:
      | urn               | tree                                                                                    |
      | urn:demo:movement | []                                                                                      |
      | urn:demo:movement | [{"manifest_path": "src/other.manifest.yaml", "domain_urn": "urn:demo:other"}]          |
      |                   | [{"manifest_path": "src/domain.manifest.yaml", "domain_urn": "urn:demo:movement"}]      |
