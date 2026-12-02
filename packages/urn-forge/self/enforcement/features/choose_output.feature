Feature: The output that the guards select

  When the outputs of an operation have when, the core must answer the first output whose when is
  true for the input, and the last output, otherwise, when no when is true. choose(operation, input)
  of the generated file gives that output, and the harness checks each answer against it.

  Scenario Outline: The first output whose when holds, or otherwise
    When I run "choose_output" with:
      | guarded_outputs | otherwise_output |
      | <guarded>       | soft_landing     |
    Then the output is "chosen_output":
      | output_name |
      | <chosen>    |

    Examples:
      | guarded                                                                                          | chosen       |
      | [{"output_name": "splat", "when_holds": true}, {"output_name": "thud", "when_holds": true}]      | splat        |
      | [{"output_name": "splat", "when_holds": false}, {"output_name": "thud", "when_holds": true}]     | thud         |
      | [{"output_name": "splat", "when_holds": false}, {"output_name": "thud", "when_holds": false}]    | soft_landing |

  Scenario: An operation with no output that has when is not a choice
    When I run "choose_output" with:
      | guarded_outputs | otherwise_output |
      | []              | soft_landing     |
    Then the input is rejected by "minItems" of "guarded_outputs"
