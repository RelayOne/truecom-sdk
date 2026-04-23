"""Agent and service registry sub-client."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from trustplane.schemas import PaginatedList, RegistryEntry, ServiceInfo

if TYPE_CHECKING:
    from trustplane.http import HttpClient


class RegistryClient:
    """Discover and manage agent and service registrations."""

    def __init__(self, http: HttpClient) -> None:
        self._http = http

    async def register_agent(
        self,
        name: str,
        did: str,
        capabilities: list[str] | None = None,
        endpoints: dict[str, str] | None = None,
        description: str = "",
    ) -> RegistryEntry:
        """Register a new agent in the registry."""
        payload: dict[str, Any] = {"name": name, "did": did}
        if capabilities:
            payload["capabilities"] = capabilities
        if endpoints:
            payload["endpoints"] = endpoints
        if description:
            payload["description"] = description
        data = await self._http.request("POST", "/v1/registry/agents", json=payload)
        return RegistryEntry.model_validate(data)

    async def update_agent(
        self,
        agent_id: str,
        name: str | None = None,
        capabilities: list[str] | None = None,
        endpoints: dict[str, str] | None = None,
        description: str | None = None,
    ) -> RegistryEntry:
        """Update an existing agent registration."""
        payload: dict[str, Any] = {}
        if name is not None:
            payload["name"] = name
        if capabilities is not None:
            payload["capabilities"] = capabilities
        if endpoints is not None:
            payload["endpoints"] = endpoints
        if description is not None:
            payload["description"] = description
        data = await self._http.request("PATCH", f"/v1/registry/agents/{agent_id}", json=payload)
        return RegistryEntry.model_validate(data)

    async def deregister_agent(self, agent_id: str) -> dict[str, Any]:
        """Remove an agent from the registry."""
        data = await self._http.request("DELETE", f"/v1/registry/agents/{agent_id}")
        return data

    async def discover(
        self,
        capability: str | None = None,
        query: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedList[RegistryEntry]:
        """Discover agents by capability or free-text query."""
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        if capability:
            params["capability"] = capability
        if query:
            params["q"] = query
        data = await self._http.request("GET", "/v1/registry/agents/discover", params=params)
        items = [RegistryEntry.model_validate(i) for i in data.get("items", [])]
        return PaginatedList[RegistryEntry](
            items=items,
            total=data.get("total", len(items)),
            page=data.get("page", page),
            page_size=data.get("page_size", page_size),
            has_more=data.get("has_more", False),
        )

    async def get_agent(self, agent_id: str) -> RegistryEntry:
        """Retrieve a single agent registration."""
        data = await self._http.request("GET", f"/v1/registry/agents/{agent_id}")
        return RegistryEntry.model_validate(data)

    async def list_agents(
        self,
        page: int = 1,
        page_size: int = 20,
        status: str | None = None,
    ) -> PaginatedList[RegistryEntry]:
        """List all registered agents."""
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        if status:
            params["status"] = status
        data = await self._http.request("GET", "/v1/registry/agents", params=params)
        items = [RegistryEntry.model_validate(i) for i in data.get("items", [])]
        return PaginatedList[RegistryEntry](
            items=items,
            total=data.get("total", len(items)),
            page=data.get("page", page),
            page_size=data.get("page_size", page_size),
            has_more=data.get("has_more", False),
        )

    async def register_service(
        self,
        name: str,
        endpoint: str,
        capabilities: list[str] | None = None,
        description: str = "",
    ) -> ServiceInfo:
        """Register a new service."""
        payload: dict[str, Any] = {"name": name, "endpoint": endpoint}
        if capabilities:
            payload["capabilities"] = capabilities
        if description:
            payload["description"] = description
        data = await self._http.request("POST", "/v1/registry/services", json=payload)
        return ServiceInfo.model_validate(data)

    async def discover_services(
        self,
        capability: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedList[ServiceInfo]:
        """Discover services by capability."""
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        if capability:
            params["capability"] = capability
        data = await self._http.request("GET", "/v1/registry/services/discover", params=params)
        items = [ServiceInfo.model_validate(i) for i in data.get("items", [])]
        return PaginatedList[ServiceInfo](
            items=items,
            total=data.get("total", len(items)),
            page=data.get("page", page),
            page_size=data.get("page_size", page_size),
            has_more=data.get("has_more", False),
        )
