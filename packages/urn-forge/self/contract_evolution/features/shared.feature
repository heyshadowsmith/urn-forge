Feature: The terms that contract_evolution shares with other domains

  A domain of self/ cannot read a definition of another domain: it declares each term that it shares,
  and tests/self.test.ts keeps each copy equal to the others. Thus each rule of a shared term holds in
  each domain that declares it, and a scenario of each domain breaks it.

  Scenario Outline: A value that breaks a rule of a shared term is rejected
    When I check a "<holder>" with:
      | <property> |
      | <value>    |
    Then the value is rejected by "<rule>" of "<term>"

    Examples:
      | holder        | property        | value   | rule      | term           |
      | used_rule     | parameter_names | ["Bad"] | pattern   | parameter_name |
      | used_rule     | rule_name       | Bad     | pattern   | rule_name      |
      | rule_meaning  | rule_text       | " "     | pattern   | rule_text      |
      | tree_manifest | manifest_path   | ""      | minLength | file_path      |

  Scenario Outline: The argument of a parameter is any JSON value
    When I check a "rule_meaning" with:
      | rule_text   | rule_arguments |
      | input.a == x | <arguments>   |
    Then the value is accepted

    Examples:
      | arguments          |
      | {"x": "text"}      |
      | {"x": true}        |
      | {"x": [1, 2]}      |
      | {"x": {"k": 1}}    |
