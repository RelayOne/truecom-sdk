"""TrustPlane SDK integrations with agent frameworks.

Each sub-module provides framework-specific wrappers around the core
:class:`~trustplane.client.TrustplaneClient`.  Imports are lazy so that
framework-specific dependencies (e.g. ``langchain-core``, ``dspy-ai``) are
only required when the corresponding integration is actually used.

Available integrations:

- ``langchain`` -- LangChain ``BaseTool`` implementations
- ``autogen`` -- AutoGen function definitions and executor
- ``openai_agents`` -- OpenAI Agents SDK tool definitions and handler
- ``llamaindex`` -- LlamaIndex-compatible tool classes
- ``haystack`` -- Haystack 2.x pipeline components
- ``dspy`` -- DSPy modules
- ``pydantic_ai`` -- Pydantic AI hooks
"""

__all__ = [
    "autogen",
    "dspy",
    "haystack",
    "langchain",
    "llamaindex",
    "openai_agents",
    "pydantic_ai",
]
