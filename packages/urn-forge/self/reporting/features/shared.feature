Feature: The terms that reporting shares with other domains

  A domain of self/ cannot read a definition of another domain: it declares each term that it shares,
  and tests/self.test.ts keeps each copy equal to the others. Thus each rule of a shared term holds in
  each domain that declares it, and a scenario of each domain breaks it.

  Scenario Outline: A value that breaks a rule of a shared term is rejected
    When I check a "<holder>" with:
      | <property> |
      | <value>    |
    Then the value is rejected by "<rule>" of "<term>"

    Examples:
      | holder      | property | value | rule      | term        |
      | gate_report | gate     | 0     | minimum   | gate_number |
      | gate_report | gate     | 6     | maximum   | gate_number |
      | gate_report | name     | nope  | enum      | gate_name   |
      | problem     | severity | fatal | enum      | severity    |
      | diff_report | from     | 1.0   | pattern   | version     |
      | diff_report | why      | ""    | minLength | reason      |
