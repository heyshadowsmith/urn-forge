Feature: The value of an output

  An output has the value of the definition that it names (run: velocity). With no definition named, it
  has the value of the definition of its own name (booking). With neither, it has no value, and the core
  answers it with answer('stay').

  Scenario Outline: An output with a value
    When I run "resolve_output" with:
      | output_name | value_definition | manifest_definitions |
      | <output>    | <named>          | <definitions>        |
    Then the output is "valued_output":
      | definition_name |
      | <definition>    |

    Examples:
      | output  | named    | definitions             | definition |
      | run     | velocity | ["velocity"]            | velocity   |
      | booking |          | ["booking", "velocity"] | booking    |
      | jump    | velocity | ["jump", "velocity"]    | velocity   |

  Scenario: An output with no value
    When I run "resolve_output" with:
      | output_name | manifest_definitions |
      | stay        | ["velocity"]         |
    Then the output is "bare_output"
